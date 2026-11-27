"""Build the Planet Parade flora libraries. Run with Blender's Python interpreter."""

import argparse
import json
import math
import struct
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parent
TAU = math.tau
COLORS = {
    "kelp": "164E51", "jade": "15986F", "lime": "A8E749", "mint": "62E8B3",
    "saffron": "FFB52D", "tangerine": "F65B37", "carmine": "B82863", "cream": "FFE997",
    "plum": "543466", "indigo": "543CB6", "iris": "9872FA", "melon": "FF7588",
    "apricot": "FFAA68", "nacre": "FFE7C2", "wine": "743759", "ochre": "BA7140",
    "aqua": "13BBAE", "lagoon": "15738A", "ice": "ABFCDB", "berry": "EC4896",
    "basalt": "393751", "slate": "655886", "opal": "47D5D7", "azure": "3785D1",
}
TONES = {
    "shadow": {"kelp","carmine","plum","wine","lagoon","basalt","indigo"},
    "light": {"mint","melon","apricot","nacre","iris","slate","opal"},
    "accent": {"lime","saffron","cream","ice","berry"},
}
ACTIVE_FAMILY = None


class SeedStream:
    """Mulberry32 shared with the classic JavaScript assembler."""
    def __init__(self, seed):
        self.state = seed & 0xffffffff

    def random(self):
        mask = 0xffffffff
        self.state = (self.state + 0x6D2B79F5) & mask
        t = self.state
        t = ((t ^ (t >> 15)) * (t | 1)) & mask
        t ^= (t + ((t ^ (t >> 7)) * (t | 61))) & mask
        return ((t ^ (t >> 14)) & mask) / 4294967296

    def choice(self, pool):
        return pool[int(self.random()*len(pool))]

    def uniform(self, a, b):
        return a+(b-a)*self.random()


def linear(v):
    v = int(v, 16) / 255
    return v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4


def material(key):
    name = "Flora / " + key.title()
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    col = COLORS[key]
    rgba = tuple(linear(col[i:i + 2]) for i in (0, 2, 4)) + (1,)
    mat = bpy.data.materials.new(name)
    if ACTIVE_FAMILY == "prismfern":
        role = "crystal"
    elif ACTIVE_FAMILY == "ribbonroot" and key in ("wine","ochre","plum","apricot"):
        role = "bark"
    elif ACTIVE_FAMILY == "inkcap" or key in ("saffron","tangerine","carmine","cream","melon","berry","wine","plum"):
        role = "flower"
    else:
        role = "foliage"
    mat["paletteRole"] = role
    mat["tone"] = mat["paletteTone"] = next((k for k,v in TONES.items() if key in v),"base")
    mat.diffuse_color = rgba
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = .54 if key in ("opal", "azure", "ice") else .8
    return mat


def radial(base, angle, distance, sideways=0, up=0):
    x, y, z = base
    c, s = math.cos(angle), math.sin(angle)
    return (x + distance*c - sideways*s, y + distance*s + sideways*c, z + up)


class Sculpt:
    def __init__(self):
        self.verts, self.faces, self.paint, self.slots = [], [], [], []
        self.sockets = {}

    def vertex(self, point):
        self.verts.append(tuple(point))
        return len(self.verts) - 1

    def polygon(self, indexes, color):
        if color not in self.slots:
            self.slots.append(color)
        self.faces.append(indexes)
        self.paint.append(self.slots.index(color))

    def stitch(self, a, b, colors):
        for i in range(len(a)):
            j = (i+1) % len(a)
            self.polygon((a[i], a[j], b[j], b[i]), colors[i % len(colors)])

    def rings(self, rings, colors, top=None):
        rings = [[self.vertex(p) for p in ring] for ring in rings]
        self.polygon(tuple(reversed(rings[0])), colors[0][0])
        for i, (a, b) in enumerate(zip(rings, rings[1:])):
            self.stitch(a, b, colors[i % len(colors)])
        self.polygon(tuple(rings[-1]), top or colors[-1][0])

    def revolve(self, base, profile, sides, colors, angle=0, scallop=0):
        rings = []
        for radius, height, offset in profile:
            ring = []
            for j in range(sides):
                a = angle + TAU*j/sides
                ripple = (1 if j % 2 else -1)*scallop
                point = radial(base, a, radius*(1+ripple), up=height + ripple*radius*.65)
                ring.append((point[0]+offset, point[1], point[2]))
            rings.append(ring)
        self.rings(rings, colors)

    def tube(self, points, radii, sides, colors):
        points = list(map(Vector, points))
        rings = []
        # Project the previous ring direction into the current normal plane.
        # This parallel frame prevents twisting at bends and along horizontal roots.
        u = Vector((0, 1, 0))
        for i, (p, radius) in enumerate(zip(points, radii)):
            t = (points[min(i+1, len(points)-1)] - points[max(0, i-1)]).normalized()
            u = u - t*u.dot(t)
            if u.length < .001:
                u = t.cross(Vector((1, 0, 0)))
            u.normalize()
            v = t.cross(u)
            rings.append([p + radius*(u*math.cos(a*TAU/sides) + v*math.sin(a*TAU/sides)) for a in range(sides)])
        self.rings(rings, colors)

    def leaf(self, base, angle, length, width, heights, colors, curl=0, spatula=False):
        # Three thick diamond sections leave a raised midrib and a visible underside.
        sections = []
        widths = (.08, .52, 1, .76, .07) if spatula else (.09, .86, 1, .55, .035)
        for t, w, h in zip((0, .22, .54, .82, 1), widths, heights):
            center = radial(base, angle, length*t, curl*t*t, h)
            sections.append([self.vertex(radial(center, angle, 0, -width*w, 0)),
                             self.vertex(radial(center, angle, 0, 0, width*w*.36)),
                             self.vertex(radial(center, angle, 0, width*w, 0)),
                             self.vertex(radial(center, angle, 0, 0, -width*w*.2))])
        self.polygon(tuple(reversed(sections[0])), colors[-1])
        for i, (a, b) in enumerate(zip(sections, sections[1:])):
            self.stitch(a, b, (colors[0] if i < 3 else colors[1], colors[1], colors[-1], colors[-1]))
        self.polygon(tuple(sections[-1]), colors[1])

    def bead(self, center, rx, ry, rz, color, sides=7):
        x, y, z = center
        pts = []
        for h, r in ((-.9,.35),(-.45,.87),(.23,1),(.82,.57),(.98,.18)):
            pts.append([(x+rx*r*math.cos(j*TAU/sides), y+ry*r*math.sin(j*TAU/sides), z+rz*h) for j in range(sides)])
        self.rings(pts, [[color]])

    def socket(self, label, pos, tilt=0, heading=0, scale=1):
        self.sockets[label] = (Matrix.Translation(Vector(pos)) @ Matrix.Rotation(heading, 4, 'Z')
                               @ Matrix.Rotation(tilt, 4, 'Y') @ Matrix.Scale(scale, 4))

    def mesh(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        for c in self.slots:
            mesh.materials.append(material(c))
        for poly, index in zip(mesh.polygons, self.paint):
            poly.material_index = index
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        return mesh


def flower_stem(s, twin):
    s.tube([(0,0,0),(-.032,.01,.24),(.04,.01,.48),(.024,0,.68)],
           [.058,.043,.04,.033], 8, [["jade","kelp","jade","jade"]])
    for i, (z, a, size) in enumerate(((.07,.3,1),(.11,2.7,.91),(.24,4.4,.75),(.43,1.2,.57))):
        s.leaf((0,0,z), a, .38*size, .106*size, [v*size for v in (0,.05,.11,.11,.17)], ("jade","lime","kelp"), curl=.05)
    s.socket("crown", (.024,0,.68))
    if twin:
        points = [(.01,0,.36),(-.16,.02,.43),(-.28,.045,.57),(-.31,.06,.62)]
        s.tube(points,[.041,.035,.033,.029],7,[["jade","kelp","jade"]])
        s.socket("side", points[-1], .22, math.pi, .72)


def sunwheel(s):
    s.revolve((0,0,0),[(.035,-.025,0),(.135,.025,0),(.09,.075,0)],9,[["jade"],["lime"]])
    for i in range(9):
        a = i*TAU/9
        s.leaf((0,0,.045), a, .37, .092, (0,.015,.055,.135,.117), ("tangerine","saffron","carmine"), .04, True)
        s.leaf((0,0,.072), a+.32, .23,.065,(0,.06,.105,.16,.15),("saffron","cream","tangerine"),-.014,True)
    s.bead((0,0,.129),.087,.087,.087,"carmine",9)
    for i in range(7):
        p = radial((0,0,.177),i*TAU/7,.053)
        s.bead(p,.023,.023,.035,"cream",5)


def starcup(s):
    s.revolve((0,0,0),[(.04,-.022,0),(.078,.06,0),(.12,.11,0)],8,[["jade"],["lime"]])
    for i in range(6):
        a = i*TAU/6
        s.leaf((0,0,.04),a,.22,.121,(0,.02,.11,.255,.31),("carmine","melon","carmine"),.038,True)
        s.leaf((0,0,.065),a+.48,.126,.061,(0,.045,.102,.158,.205),("tangerine","saffron","carmine"),-.01)
    for i in range(4):
        a=i*TAU/4
        p=radial((0,0,.08),a,.038,up=.19+(i%2)*.038)
        s.tube([(0,0,.06),p],[.011,.009],5,[["cream"]])
        s.bead(p,.031,.031,.044,"saffron",6)


def mushroom_stipe(s, twin):
    s.revolve((0,0,0),[(.135,-.009,0),(.165,.05,0),(.092,.18,-.028),(.07,.37,-.014),(.082,.49,.045)],
              10,[["nacre","apricot","nacre"],["nacre"],["nacre","nacre","apricot"],["nacre"]])
    s.revolve((-.012,0,.29),[(.095,-.024,0),(.125,0,0),(.075,.055,0)],12,[["iris","plum"],["nacre","apricot"]],scallop=.095)
    s.socket("crown",(.045,0,.49),.08)
    if twin:
        pts=[(.035,0,.04),(.18,.03,.095),(.28,.025,.19),(.29,.025,.27)]
        s.tube(pts,[.091,.072,.061,.063],8,[["nacre","apricot","nacre"]])
        s.socket("side",pts[-1],.22,0,.62)


def parasol(s):
    # Continuous cap with distinct gill wedges on the underside.
    s.revolve((0,0,0),[(.035,-.04,0),(.13,-.028,0),(.44,-.085,0),(.456,-.056,0),(.337,.087,-.018),(.165,.18,-.029),(.041,.202,-.032)],
              24,[["nacre"],["apricot","plum","nacre"],["iris"],["indigo","indigo","iris","indigo"],["indigo"],["iris"]],scallop=.022)
    for i in range(10):
        a=i*TAU/10+.17
        p=radial((-.01,0,.076),a,.31,up=(1-math.cos(a))*.006)
        s.bead(p,.038,.035,.033,"mint",6)
    for i in range(5):
        s.bead(radial((-.025,0,.167),i*TAU/5,.15),.027,.027,.019,"iris",5)


def inkbell(s):
    s.revolve((0,0,0),[(.04,-.025,0),(.24,-.073,0),(.244,-.025,0),(.194,.08,0),(.136,.24,.014),(.046,.315,.051),(.017,.309,.08)],
              18,[["plum","apricot","nacre"],["cream"],["melon","carmine","melon"],["carmine","melon","tangerine"],["melon"],["saffron"]],scallop=.065)
    for i in range(8):
        s.bead(radial((.005,0,.105),i*TAU/8,.169),.027,.027,.036,"nacre",6)


def pitcher_base(s, twin):
    for i in range(7):
        a=i*TAU/7
        s.leaf((0,0,.004),a,.37+(i%2)*.08,.107,(0,.085,.137,.109,.175),("lagoon","aqua","kelp"),.08)
    main=[(0,0,0),(.056,.01,.15),(.025,.018,.28),(-.044,0,.38)]
    s.tube(main,[.113,.091,.07,.059],9,[["lagoon","jade","lagoon"]])
    s.socket("crown",main[-1],.16,math.pi)
    if twin:
        pts=[(.044,.004,.13),(.143,-.045,.174),(.28,-.065,.29),(.285,-.065,.335)]
        s.tube(pts,[.075,.064,.05,.04],8,[["lagoon","jade","lagoon"]])
        s.socket("side",pts[-1],.24,0,.65)


def pitcher(s):
    # Profile returns inward to form a deep, visible cavity and candy-colored lip.
    s.revolve((0,0,0),[(.039,-.018,0),(.083,.035,0),(.169,.155,-.022),(.183,.285,-.015),
                          (.122,.4,.01),(.153,.438,.014),(.157,.469,.014),(.119,.469,.014),
                          (.104,.418,.015),(.073,.324,0)],12,
              [["lagoon"],["jade","lagoon","jade"],["aqua","jade","jade"],["aqua","jade","aqua"],
               ["berry"],["melon","berry"],["cream","melon"],["wine"],["plum"]])
    s.tube([(-.089,0,.395),(-.167,0,.462),(-.155,0,.544)], [.032,.025,.025],7,[["aqua"]])
    s.leaf((-.155,0,.535),.05,.273,.129,(0,.052,.067,.034,-.023),("berry","melon","wine"),.023,True)
    for a in (.58,2.65,4.73):
        s.leaf(radial((-.01,0,.12),a,.11),a,.107,.042,(0,.042,.136,.205,.235),("lime","mint","lagoon"))


def fiddle(s):
    p=[(0,0,-.016),(.041,0,.11),(.076,0,.27),(.058,0,.4),(-.027,0,.49),(-.143,0,.52),
       (-.232,0,.466),(-.256,0,.366),(-.198,0,.306),(-.135,0,.328),(-.126,0,.383)]
    s.tube(p,[.054,.062,.067,.065,.059,.057,.052,.047,.04,.032,.019],8,[["lagoon","aqua","jade","aqua"]])
    for i,(idx,a) in enumerate(((1,.22),(2,2.96),(3,.53),(4,2.66))):
        scale=1-i*.135
        s.leaf(p[idx],a,.259*scale,.071*scale,[h*scale for h in (0,.025,.1,.16,.171)],("aqua","lime","kelp"),.042)
    s.bead(p[-1],.041,.043,.048,"melon")
    for idx in (5,6,7):
        x,y,z=p[idx]
        s.bead((x,-.042,z),.025,.028,.027,"lime",6)


def root_heart(s, fan):
    s.revolve((0,0,0),[(.084,-.015,0),(.146,.045,0),(.107,.159,-.015),(.035,.232,-.037)],8,
              [["wine","ochre","wine"],["wine","ochre","wine","wine"],["ochre"]])
    angles = [.06,2.23,4.42] if fan else [.12,3.29]
    for i,a in enumerate(angles):
        p=[radial((0,0,.12),a,.025),radial((0,0,0),a,.17,up=.087),radial((0,0,0),a,.29,sideways=.024,up=.042)]
        s.tube(p,[.086,.068,.049],8,[["wine","ochre","wine","plum"]])
        s.socket("runner"+str(i+1),p[-1],math.radians(82),a,1-i*.065)
    for i in range(4):
        s.leaf((-.025,0,.125),i*TAU/4,.17,.04,(0,.022,.078,.12,.146),("jade","mint","kelp"))


def runner(s, fork):
    pts=[(0,0,-.024),(.025,0,.09),(.061,.024,.205),(.064,.055,.313),(.04,.092,.42)]
    s.tube(pts,[.052,.055,.044,.047,.036],8,[["wine","ochre","wine","wine","plum"]])
    s.socket("tip",pts[-1],.18,1.4,.83)
    p=pts[2]
    s.leaf(p,.25,.127,.04,(0,.018,.057,.083,.1),("jade","mint","kelp"),.016)
    if fork:
        branch=[p,(-.039,.044,.242),(-.113,.063,.29),(-.162,.072,.337)]
        s.tube(branch,[.041,.037,.032,.026],7,[["wine","ochre","wine"]])
        s.socket("spur",branch[-1],.7,math.pi,.68)
    for idx in (1,3):
        x,y,z=pts[idx]
        s.bead((x-.037,y+.012,z),.023,.021,.032,"apricot",6)


def tendril(s):
    p=[(0,0,-.02),(.014,.003,.087),(.065,0,.16),(.077,-.008,.247),(.035,-.01,.302),(-.033,0,.305),
       (-.068,.008,.268),(-.058,.013,.224),(-.014,.014,.218)]
    s.tube(p,[.042,.039,.035,.031,.027,.024,.018,.016,.009],7,[["wine","ochre","wine"]])
    s.bead(p[-1],.022,.02,.022,"mint",6)
    s.leaf(p[2],.15,.113,.052,(0,.023,.043,.038,.065),("jade","mint","kelp"),.022)


def crystal(s, base, height, radius, angle, drift, colors):
    s.revolve(base,[(radius*.62,-.008,0),(radius,.12*height,drift*.15),(radius*.88,.68*height,drift*.66),
                    (radius*.75,.76*height,drift*.76),(radius*.024,height,drift)],
              6,[[colors[0],colors[1]],[colors[0],colors[1],colors[0],colors[2]],
                 [colors[2],colors[0],colors[2]],[colors[1],colors[2],colors[1],colors[0]]],angle=angle)


def geode(s, fan):
    s.revolve((0,0,0),[(.198,-.023,0),(.259,.044,-.018),(.19,.116,.015),(.083,.138,.005)],9,
              [["basalt","slate","basalt"],["slate","basalt","slate"],["opal","slate"]],scallop=.08)
    for i in range(8):
        a=i*TAU/8+.17
        crystal(s,radial((0,0,.043),a,.165),.084+(i%3)*.054,.044+(i%2)*.016,a,.027*math.cos(a),("slate","iris","ice"))
    s.socket("crown",(0,0,.1),.08,.12)
    if fan:
        s.socket("west",(-.127,.015,.1),.49,3.02,.77)
        s.socket("east",(.117,.037,.094),.59,.54,.58)


def prism_fork(s):
    crystal(s,(0,0,0),.31,.081,0,-.033,("azure","opal","ice"))
    crystal(s,(.063,.027,.024),.187,.061,.35,.057,("indigo","iris","opal"))
    s.socket("tip",(-.022,0,.215),.12,2.6,.89)
    s.socket("spur",(.103,.027,.145),.36,.24,.64)


def lance(s):
    crystal(s,(0,0,0),.54,.104,.15,-.065,("azure","opal","ice"))
    crystal(s,(.057,-.024,.025),.245,.058,.5,.085,("indigo","iris","opal"))
    crystal(s,(-.055,.034,.015),.177,.045,.18,-.06,("azure","opal","ice"))


def crystal_bloom(s):
    for i in range(6):
        a=i*TAU/6
        s.leaf((0,0,.02),a,.219,.078,(0,.047,.142,.22,.279),("iris","opal","indigo"),.032)
    crystal(s,(0,0,0),.344,.071,.31,.013,("indigo","iris","ice"))


FAMILIES = {
    "sugarflare": ("Tinted meadow flowers", {"single-stem": lambda s: flower_stem(s,False),
        "forked-stem": lambda s: flower_stem(s,True), "sunwheel": sunwheel, "star-cup": starcup}),
    "inkcap": ("Gilled mushrooms", {"single-stipe": lambda s: mushroom_stipe(s,False),
        "nurse-stipe": lambda s: mushroom_stipe(s,True), "pleated-parasol": parasol, "ink-bell": inkbell}),
    "tidepitcher": ("Alien carnivorous flora", {"single-rosette": lambda s: pitcher_base(s,False),
        "twin-rosette": lambda s: pitcher_base(s,True), "lid-pitcher": pitcher, "curled-frond": fiddle}),
    "ribbonroot": ("Surface roots and trailing vines", {"split-heart": lambda s: root_heart(s,False),
        "fan-heart": lambda s: root_heart(s,True), "runner": lambda s: runner(s,False),
        "forked-runner": lambda s: runner(s,True), "coiled-tip": tendril}),
    "prismfern": ("Crystalline vegetation", {"geode": lambda s: geode(s,False),
        "fan-geode": lambda s: geode(s,True), "prism-fork": prism_fork, "lance": lance, "lotus": crystal_bloom}),
}

# A family grammar has three ordered pools. Each outgoing socket independently
# receives a branch (if budget remains) or a terminal. All joints use +Z in Blender.
RULES = {
    "sugarflare": (["single-stem","forked-stem"],[],["sunwheel","star-cup"],0),
    "inkcap": (["single-stipe","nurse-stipe"],[],["pleated-parasol","ink-bell"],0),
    "tidepitcher": (["single-rosette","twin-rosette"],[],["lid-pitcher","curled-frond"],0),
    "ribbonroot": (["split-heart","fan-heart"],["runner","forked-runner"],["coiled-tip"],2),
    "prismfern": (["geode","fan-geode"],["prism-fork"],["lance","lotus"],1),
}


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.context.scene.unit_settings.system = 'METRIC'


def collection(name):
    col=bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def add_object(name, data, col):
    obj=bpy.data.objects.new(name,data)
    col.objects.link(obj)
    return obj


def export_glb(path, objects):
    path.parent.mkdir(parents=True,exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    result = bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,
                                      export_yup=True,export_extras=True,export_animations=False,
                                      export_texcoords=False,export_tangents=False,export_cameras=False,
                                      export_lights=False,export_apply=False)
    assert 'FINISHED' in result and path.is_file()


def gltf_matrix(m):
    yup=Matrix.Rotation(math.radians(-90),4,'X')
    m=yup @ m @ yup.inverted()
    return [round(float(m[row][col]),7) for col in range(4) for row in range(4)]


def rel(path):
    return path.relative_to(ROOT.parent).as_posix()


def make_modules(family, modelers, col):
    stock={}
    for key,build in modelers.items():
        sculpt=Sculpt()
        build(sculpt)
        obj=add_object(family+"."+key,sculpt.mesh(key),col)
        obj["module"]=key
        root=obj
        objects=[obj]
        for label, mat in sculpt.sockets.items():
            socket=add_object(family+"."+key+"."+label, None, col)
            socket.empty_display_type='ARROWS'
            socket.empty_display_size=.055
            socket.parent=root
            socket.matrix_basis=mat
            socket["socket"]=label
            objects.append(socket)
        path=ROOT/family/"modules"/(key+".glb")
        export_glb(path,objects)
        stock[key]=(obj,sculpt.sockets,{"path":rel(path),"sockets":{k:gltf_matrix(m) for k,m in sculpt.sockets.items()}})
    return stock


def assemble(family, seed, stock, col):
    rng=SeedStream(seed)
    roots,branches,ends,budget=RULES[family]
    records=[]
    objects=[]
    def place(key, transform, depth, parent=None, socket=None, roll=0):
        idx=len(records)
        proto,sockets,_=stock[key]
        obj=add_object(f"{family}_{seed}_{idx:02}_{key}",proto.data,col)
        obj["module"]=key
        obj["instance"]=idx
        if parent is not None:
            obj.parent=objects[parent]
        obj.matrix_basis=transform
        objects.append(obj)
        records.append({"id":idx,"module":key,"parent":parent,"socket":socket,"rollRadians":round(roll,7)})
        for label, frame in sockets.items():
            sprout=depth<budget and (family=="ribbonroot" and depth==0 or rng.random()<.48)
            child=rng.choice(branches if sprout else ends)
            # Axial roll preserves the socket's growth axis and seating height.
            child_roll=rng.uniform(-.57,.57) if family=="ribbonroot" else rng.uniform(0,TAU)
            place(child,frame @ Matrix.Rotation(child_roll,4,'Z'),depth+1,idx,label,child_roll)
    place(rng.choice(roots), Matrix.Identity(4), 0)
    path=ROOT/family/"examples"/f"seed-{seed}.glb"
    export_glb(path,objects)
    return objects,{"seed":seed,"path":rel(path),"instances":records}


def arrange_screen():
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                space=area.spaces.active
                space.overlay.show_floor=False
                space.overlay.show_axis_x=False
                space.overlay.show_axis_y=False
                space.overlay.show_extras=False
                space.shading.color_type='MATERIAL'
                space.shading.light='STUDIO'
                space.shading.show_cavity=True
                space.region_3d.view_rotation = Vector((.68,-1.3,.69)).to_track_quat('Z','Y')
                space.region_3d.view_perspective='ORTHO'
                space.region_3d.view_distance=5.8
                space.region_3d.view_location=(0,0,.28)


def build_family(family,seeds):
    global ACTIVE_FAMILY
    ACTIVE_FAMILY = family
    fresh()
    title,builders=FAMILIES[family]
    shelf=collection("01  |  Individual modules")
    stock=make_modules(family,builders,shelf)
    examples=[]
    spacing=2.6 if family=="ribbonroot" else 1.6
    for i,seed in enumerate(seeds):
        col=collection(f"{i+2:02}  |  Specimen {seed}")
        objects,record=assemble(family,seed,stock,col)
        objects[0].location.x=(i-(len(seeds)-1)/2)*spacing
        examples.append(record)
    # Move the authoring shelf only after exporting socket-local module files.
    for i,(obj,_,_) in enumerate(stock.values()):
        obj.location=(1.04*(i-(len(stock)-1)/2),1.85,0)
    bpy.ops.object.select_all(action='DESELECT')
    arrange_screen()
    source=ROOT/family/(family+".blend")
    bpy.ops.wm.save_as_mainfile(filepath=str(source),compress=True)
    roots,branches,terminals,budget=RULES[family]
    return {"label":title,"source":rel(source),"roots":roots,"branches":branches,
            "terminals":terminals,"maxBranchDepth":budget,
            "modules":{key:record for key,(_,_,record) in stock.items()},"examples":examples}


def validate(doc):
    for family in doc["families"].values():
        for record in [*family["modules"].values(),*family["examples"]]:
            raw=(ROOT.parent/record["path"]).read_bytes()
            assert struct.unpack_from('<4sII',raw)==(b'glTF',2,len(raw))
            n=struct.unpack_from('<I',raw,12)[0]
            g=json.loads(raw[20:20+n])
            assert g["meshes"] and g["materials"] and not g.get("images")
            assert all(mat.get("extras",{}).get("paletteRole") in ("flower","foliage","bark","crystal") for mat in g["materials"])
            for mesh in g["meshes"]:
                for p in mesh["primitives"]:
                    assert int(p.get("mode",4))==4 and g["accessors"][p["indices"]]["count"]%3==0
            if "sockets" in record:
                assert set(record["sockets"])=={node["extras"]["socket"] for node in g["nodes"] if "socket" in node.get("extras",{})}
            if "instances" in record:
                assert len(record["instances"])==len(g["nodes"])
                for row in record["instances"][1:]:
                    p=record["instances"][row["parent"]]
                    assert row["socket"] in family["modules"][p["module"]]["sockets"]
        assert (ROOT.parent/family["source"]).stat().st_size>10000


def write_runtime_catalog(doc):
    target=ROOT/"flora.js"
    start="/* GENERATED SOCKET DATA */"
    end="/* END SOCKET DATA */"
    before, data=target.read_text(encoding="utf-8").split(start,1)
    _, after=data.split(end,1)
    lines=[]
    for key,f in doc["families"].items():
        data={k:f[k] for k in ("roots","branches","terminals","maxBranchDepth")}
        data["sockets"]={k:m["sockets"] for k,m in f["modules"].items()}
        lines.append("    "+json.dumps(key)+": "+json.dumps(data,separators=(",",":")))
    target.write_text(before+start+"\n  const catalog = {\n"+",\n".join(lines)+"\n  };\n  "+end+after,encoding="utf-8")


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--seeds",type=int,nargs="+",default=[1,8,23])
    parser.add_argument("--family",choices=FAMILIES)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    target=ROOT/"flora.json"
    doc={"axis":"glTF Y-up","units":"metres","socketLayout":"column-major local glTF matrix","families":{}}
    if args.family and target.exists():
        doc=json.loads(target.read_text(encoding="utf-8"))
    for f in ([args.family] if args.family else FAMILIES):
        doc["families"][f]=build_family(f,list(dict.fromkeys(args.seeds)))
    validate(doc)
    target.write_text(json.dumps(doc,indent=2)+"\n",encoding="utf-8")
    write_runtime_catalog(doc)
    print("Verified flora modules, assembly graphs and editable sources.")
