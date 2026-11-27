"""Rebuild the seven weather components with Blender in background mode."""
from pathlib import Path
import json
import math
import random

import bpy
from mathutils import Vector
from mathutils import noise


ROOT = Path(__file__).resolve().parent
TAU = math.tau
sin, cos, pi = math.sin, math.cos, math.pi
# All construction below uses the exported glTF axes: Y is up, +Z downstream.
def blender_point(p):
    return (p[0], -p[2], p[1])


PAINT = {
    "deep": ("147785", .26, 0),
    "water": ("36BEBD", .21, 0),
    "shallow": ("70D9C4", .27, 0),
    "foam": ("E0F9E8", .47, .04),
    "froth": ("A9E8DA", .39, 0),
    "crust": ("332D39", .94, 0),
    "scoria": ("623A40", .88, 0),
    "lava": ("E35223", .52, .32),
    "hot": ("FFBF45", .4, .74),
    "cloud": ("CFDBDF", .94, 0),
    "cloudlight": ("FFF0D5", .89, .03),
    "cloudshade": ("A5B9C9", .95, 0),
    "storm": ("767D95", .97, 0),
    "stormlight": ("AAB3C0", .92, 0),
    "stormshade": ("484E68", .95, 0),
    "smoke": ("5E5661", .97, 0),
    "soot": ("3E3B48", .97, 0),
    "smokelight": ("897D82", .97, 0),
}


def linear(value):
    c = int(value, 16) / 255
    return c / 12.92 if c < .04045 else ((c+.055)/1.055)**2.4


def material(role):
    name = "WX_" + role
    if mat := bpy.data.materials.get(name):
        return mat
    hue, rough, emission = PAINT[role]
    color = tuple(linear(hue[i:i+2]) for i in (0, 2, 4)) + (1,)
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = color
    mat.use_nodes = True
    node = mat.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value = color
    node.inputs["Roughness"].default_value = rough
    node.inputs["Emission Color"].default_value = color
    node.inputs["Emission Strength"].default_value = emission
    return mat


def mesh(name, vertices, faces, paints, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata([blender_point(p) for p in vertices], [], faces)
    data.update()
    ob = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(ob)
    if isinstance(paints, str):
        paints = [paints] * len(faces)
    slots = list(dict.fromkeys(paints))
    for role in slots:
        data.materials.append(material(role))
    for f, role in zip(data.polygons, paints):
        f.material_index = slots.index(role)
        f.use_smooth = smooth
    return ob


def surface(name, width_steps, length_steps, sample, color):
    verts, faces, colors = [], [], []
    for j in range(length_steps+1):
        for i in range(width_steps+1):
            verts.append(sample(i/width_steps, j/length_steps))
    for j in range(length_steps):
        for i in range(width_steps):
            p = j*(width_steps+1)+i
            faces.append((p, p+width_steps+1, p+width_steps+2, p+1))
            colors.append(color((i+.5)/width_steps, (j+.5)/length_steps))
    return mesh(name, verts, faces, colors, smooth=True)


def stroke(name, path, radius, role, count=22, sides=5):
    """Tapered 3D tube; a transported frame works on the vertical fall too."""
    verts, faces = [], []
    for j in range(count+1):
        t = j/count
        center = Vector(path(t))
        axis = (Vector(path(min(1,t+.001)))-Vector(path(max(0,t-.001)))).normalized()
        reference = Vector((0,1,0)) if abs(axis.y) < .85 else Vector((1,0,0))
        n = axis.cross(reference).normalized()
        b = axis.cross(n).normalized()
        width = radius(t) if callable(radius) else radius*(.06+.94*sin(pi*t)**.56)
        for i in range(sides):
            angle = TAU*i/sides
            verts.append(center + width*(n*cos(angle)+b*sin(angle)))
            if j:
                old = (j-1)*sides
                a, c = old+i, old+(i+1)%sides
                faces.append((a,c,c+sides,a+sides))
    faces.append(tuple(reversed(range(sides))))
    faces.append(tuple(range(count*sides,(count+1)*sides)))
    return mesh(name,verts,faces,role,smooth=True)


def ellipsoid(name, center, scale, role, spin=0):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1, location=blender_point(center))
    ob = bpy.context.object
    ob.name = name
    ob.scale = (scale[0],scale[2],scale[1])
    ob.rotation_euler.z = spin
    ob.data.materials.append(material(role))
    return ob


def tidal_swell(r):
    # A pair of asymmetric shoaling breakers. Their tapered ends let a patch
    # overlap the host water without a rectangular water-tile silhouette.
    for k, (x0,z0,extent,height) in enumerate([(-.18,.03,2.8,.59),(.5,-1.18,1.95,.32)]):
        def profile(u, v):
            lip = sin(pi*u)**.63
            s = sin(pi*v)**.79
            x = x0+(u-.5)*extent*2
            z = z0+(.42*cos(1.7*pi*u)+.17*sin(3.2*pi*u)) + (v-.58)*1.34*(.32+.68*lip)
            y = lip*height*(s**1.45)*(.48+v*1.09)
            return (x,y,z)
        surface("Breaker_%d" % k,28,9,profile,
                lambda u,v: "deep" if v<.18 else "water" if v<.55 else "shallow")
        for j,(start,end) in enumerate([(.06,.27),(.295,.63),(.65,.92),(.21,.39),(.45,.58),(.67,.81)]):
            v = .61 if j<3 else .78
            def line(t):
                u=start+(end-start)*t
                x,y,z=profile(u,v+.039*sin(t*TAU*1.7+j))
                return x,y+.017,z
            stroke("Breaking_cap", line,.022+height*.035,"foam" if j<3 else "froth")
        for i in range(17):
            u = r.uniform(.16,.88)
            x,y,z=profile(u,r.uniform(.60,.74))
            sz=r.uniform(.014,.047)
            ellipsoid("Salt_spray", (x,y+r.uniform(.045,.15),z+.03), (sz,sz*1.25,sz),"foam")


def river(r):
    def sample(u,v):
        x=(u-.5)*1.78*(1+.08*sin(TAU*v))+.31*sin(TAU*v)**2
        z=(v-.5)*4
        y=.016*sin(pi*v)**2*(sin(TAU*u+8*v)+.52*cos(TAU*v-9*u))
        return x,y,z
    surface("Braided_current",16,28,sample,
            lambda u,v: "shallow" if min(u,1-u)<.12 else "water" if min(u,1-u)<.28 else "deep")
    for i in range(20):
        u = r.uniform(.035,.11) if i%3==0 else r.uniform(.16,.86)
        start=r.uniform(.015,.82)
        length=min(.973-start,r.uniform(.055,.23))
        def line(t):
            x,y,z=sample(u+.016*sin(t*pi+i),start+length*t)
            return x,y+.024,z
        stroke("Surface_streak",line,r.uniform(.008,.018),"froth" if i%3 else "foam",14)


def fall(r):
    # Longitudinal samples pass over a rounded lip, fan out, and land at Y=0.
    def sample(u,v):
        spread=.80+.15*v+.07*sin(pi*v*2)
        x=(u-.5)*2*spread
        y=2.6*(1-v**1.67)+.032*sin(19*u+5*v)*sin(pi*v)
        z=-.72+1.07*(1-math.exp(-4.2*v))+.12*v+.045*sin(20*u+2*v)
        return x,y,z
    surface("Fluted_curtain",32,24,sample,
            lambda u,v: "deep" if sin(31*u)<-.79 else "shallow" if sin(39*u+.5*v)>.38 else "water")
    for i in range(23):
        u=(i+.7)/24
        start=r.uniform(0,.43)
        end=min(.997,start+r.uniform(.29,.85))
        def line(t):
            x,y,z=sample(u+.008*sin(t*8+i),start+(end-start)*t)
            return x,y+.008,z+.027
        stroke("Cascade_filament",line,r.uniform(.008,.023),"foam" if i%3==0 else "froth",22)
    for ring in range(3):
        for k in range(3):
            start=TAU*(k/3+.048*ring)
            def arc(t):
                a=start+t*1.66
                return ((.64+.29*ring)*cos(a),.027+ring*.005,
                        .46+(.25+.24*ring)*sin(a))
            stroke("Plunge_ring",arc,.019+.005*(2-ring),"froth" if ring==2 else "foam")
    for i in range(36):
        p=(r.uniform(-.88,.88),r.uniform(.07,.38)**1.6,r.uniform(.28,.8))
        sz=r.uniform(.016,.041)
        ellipsoid("Plunge_drop",p,(sz,sz*1.65,sz),"foam")


def lava(r):
    def sample(u,v):
        taper=.7+.25*sin(pi*v)+.14*sin(2*pi*v)
        return ((u-.5)*2.1*taper+.38*sin(TAU*v),.017*sin(20*u+9*v),(v-.5)*4)
    surface("Incandescent_runnel",12,35,sample,lambda u,v:"lava")
    # Offset Voronoi plates keep the fissure network continuous at junctions.
    sites=[(r.uniform(-.3,1.3),r.uniform(-.15,1.15)) for _ in range(66)]
    def clip(poly, sx,sy, ox,oy):
        nx,ny=(ox-sx)*.53**2,oy-sy
        mx,my=(ox+sx)/2,(oy+sy)/2
        result=[]
        for i,a in enumerate(poly):
            b=poly[(i+1)%len(poly)]
            da=(a[0]-mx)*nx+(a[1]-my)*ny
            db=(b[0]-mx)*nx+(b[1]-my)*ny
            if da<=0: result.append(a)
            if (da<0)!=(db<0):
                t=da/(da-db)
                result.append((a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t))
        return result
    for idx,(sx,sy) in enumerate(sites):
        poly=[(0,0),(1,0),(1,1),(0,1)]
        for ox,oy in sites:
            if (sx,sy)!=(ox,oy) and poly:
                poly=clip(poly,sx,sy,ox,oy)
        if len(poly)<3: continue
        cx=sum(p[0] for p in poly)/len(poly)
        cy=sum(p[1] for p in poly)/len(poly)
        verts=[]
        inset=r.uniform(.80,.93)
        outline=[]
        for i,(u,v) in enumerate(poly):
            nx,ny=poly[(i+1)%len(poly)]
            steps=max(1,math.ceil(abs(ny-v)*33))
            for j in range(steps):
                outline.append((u+(nx-u)*j/steps,v+(ny-v)*j/steps))
        for f, h in ((inset,.03),(inset*.88,.058)):
            for u,v in outline:
                x,y,z=sample(cx+f*(u-cx),cy+f*(v-cy))
                verts.append((x,.018+h+y*.13,z))
        n=len(outline)
        faces=[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
        faces.append(tuple(reversed(range(n,n*2))))
        mesh("Cooling_plate",verts,faces,["scoria"]*n+["crust" if idx%5 else "scoria"])
    for i in range(9):
        u,v=r.uniform(.09,.9),r.uniform(.075,.91)
        x,y,z=sample(u,v)
        # Bright flecks at the margin represent exposed melt.
        x0,_,z=sample(.025 if i%2 else .975,v)
        stroke("Molten_margin",lambda t:(x0+.027*sin(pi*t),.044,z+t*.13),
               .013,"hot",9)


def billow(name, lobes, roles, resolution, simplify):
    # Continuous metaball unions retain the irregular silhouette between lobes.
    meta=bpy.data.metaballs.new(name)
    meta.resolution=resolution
    meta.render_resolution=resolution
    meta.threshold=.62
    ob=bpy.data.objects.new(name,meta)
    bpy.context.collection.objects.link(ob)
    for x,y,z,w,h,d in lobes:
        elem=meta.elements.new()
        elem.type='ELLIPSOID'
        elem.co=blender_point((x,y,z))
        elem.radius=1
        elem.size_x=w
        elem.size_y=d
        elem.size_z=h
        elem.stiffness=1.95
    bpy.context.view_layer.objects.active=ob
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.ops.object.convert(target='MESH')
    ob=bpy.context.view_layer.objects.active
    for vert in ob.data.vertices:
        p=vert.co.copy()
        sample=noise.noise_vector(p*2.7+Vector((1.68,2.91,4.12)))[0]
        vert.co+=vert.normal*(sample*.071+.023*noise.noise_vector(p*6.2)[1])
    ob.data.update()
    decimate=ob.modifiers.new("Facet spacing",'DECIMATE')
    decimate.ratio=simplify
    bpy.ops.object.modifier_apply(modifier=decimate.name)
    verts=ob.data.vertices
    bottom=min(v.co.z for v in verts)
    top=max(v.co.z for v in verts)
    # A smoothly interpolated vertex pigment follows the underside of each
    # lobe. This preserves its rolled shape under a change in the world's light.
    mat=material(roles[1])
    ob.data.materials.append(mat)
    attr=ob.data.color_attributes.new(name="Cloud shading",type='FLOAT_COLOR',domain='POINT')
    ob.data.color_attributes.active_color=attr
    modulate=mat.node_tree.nodes.new("ShaderNodeMixRGB")
    modulate.blend_type="MULTIPLY"
    modulate.inputs[0].default_value=1
    modulate.inputs[1].default_value=mat.diffuse_color
    vertex_color=mat.node_tree.nodes.new("ShaderNodeVertexColor")
    vertex_color.layer_name=attr.name
    mat.node_tree.links.new(vertex_color.outputs["Color"],modulate.inputs[2])
    mat.node_tree.links.new(modulate.outputs["Color"],mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"])
    for vertex in verts:
        x,y,z=vertex.co
        h=(z-bottom)/(top-bottom)
        roll=(vertex.normal.z+1)*.5
        t=min(1,max(0,.46*h+.54*roll+.075*noise.noise_vector(vertex.co*3.5)[2]))
        color=(.46+.54*t,.52+.48*t,.61+.39*t,1)
        attr.data[vertex.index].color=color
    for f in ob.data.polygons:
        f.use_smooth=True
    return ob


def cumulus(r):
    lobes=[(-1.7,.45,.0,1.25,.57,.9),(-.7,.66,.1,1.7,.95,1),
           (.3,.91,.08,1.26,1.6,1.2),(1.03,.74,-.02,1.12,.94,1),
           (1.89,.43,.04,.88,.63,.79),(0,.4,-.49,1.33,.6,.76)]
    lobes.extend([(-.63,1.3,.34,.83,.74,.79),(.02,1.55,.37,.67,.55,.63),
                  (.61,1.38,-.33,.69,.65,.59),(1.06,1.11,.32,.77,.68,.61)])
    for i in range(15):
        x=r.uniform(-2,2)
        h=.25+.55*(1-abs(x)/2)
        lobes.append((x,r.uniform(.38,.86),r.choice([-1,1])*r.uniform(.48,.68),
                      r.uniform(.32,.57),r.uniform(.31,.49)+h*.26,r.uniform(.38,.58)))
    billow("Sunlit_cumulus",lobes,("cloudshade","cloud","cloudlight"),.074,.44)


def shelf(r):
    lobes=[]
    for i in range(19):
        x=(i/18-.5)*5.8
        z=.33*sin(i/18*pi*1.3)
        lobes.append((x,.65+.12*sin(i*.6),z,r.uniform(.85,1.23),
                      r.uniform(.48,.77),r.uniform(.91,1.3)))
        if 2<i<16:
            lobes.append((x+.1,1.02+.10*sin(i),z-.45,r.uniform(.63,1.16),
                          r.uniform(.62,1.18),r.uniform(.61,.97)))
        if i%2==0:
            lobes.append((x,.41,z+.56,r.uniform(.45,.73),
                          r.uniform(.24,.48),r.uniform(.34,.51)))
    billow("Rolling_gust_front",lobes,("stormshade","storm","stormlight"),.085,.40)


def smoke(r):
    lobes=[]
    for i in range(14):
        t=i/13
        x=.85*t**1.6+.12*sin(t*9)
        z=.16*cos(t*8)
        rad=.18+.60*t
        lobes.append((x,.16+t*3.4,z,rad*1.4,rad*1.55,rad*1.2))
        for j in range(3):
            a=TAU*(j/3+.8*t)+r.uniform(-.3,.3)
            lobes.append((x+cos(a)*rad*.65,.16+3.4*t+r.uniform(-.13,.13),
                          z+sin(a)*rad*.6,rad*r.uniform(.54,.83),
                          rad*r.uniform(.64,.98),rad*r.uniform(.59,.95)))
    lobes.extend([(.40,3.55,.30,.60,.73,.69),(1.29,3.75,.16,.71,.85,.65),
                  (.86,4.04,-.11,.65,.53,.61),(1.51,3.38,-.16,.59,.56,.59),
                  (.35,2.64,-.43,.45,.53,.58),(.98,2.79,.49,.58,.66,.56),
                  (.21,1.66,.31,.31,.38,.32)])
    billow("Wind_lifted_ash",lobes,("soot","smoke","smokelight"),.055,.46)
    for i in range(24):
        t=r.uniform(.05,.72)
        a=r.uniform(0,TAU)
        rad=.22+.7*t
        p=(.7*t+cos(a)*rad,t*3.65,sin(a)*rad)
        size=r.uniform(.014,.039)*(1.1-t)
        ellipsoid("Lofted_cinder",p,(size,size*r.uniform(1.4,2.3),size),
                  "hot" if i%3 else "lava")


ASSETS=[
    ("tidal-swell",tidal_swell,"A pair of shoaling crests with broken foam caps.","Waterline beneath the main crest."),
    ("river-reach",river,"Bending stream with shallows and bank streaks.","Tile center. Both ends meet at X=0 and Z=+/-2."),
    ("waterfall-curtain",fall,"Fluted fall, spray and impact rings.","Bed at the plunge toe. Top lip is 2.6 m above grade."),
    ("lava-runnel",lava,"Glowing fissures beneath irregular crust rafts.","Tile center. The four-metre channel flows along +Z."),
    ("cumulus",cumulus,"Fair-weather cumulus with a soft scalloped base.","Cloud base at nominal altitude."),
    ("storm-shelf",shelf,"Rolled gust front with a broad dark underside.","Cloud base at nominal altitude."),
    ("volcanic-plume",smoke,"Leaning volcanic plume with buoyant billows and cinders.","Vent outlet at ground level."),
]


def build():
    for folder in ("models","blender"):
        (ROOT/folder).mkdir(exist_ok=True)
    stats=[]
    for index,(slug,create,description,anchor) in enumerate(ASSETS):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.preferences.filepaths.save_version=0
        bpy.context.scene.unit_settings.system="METRIC"
        create(random.Random(1907+index))
        objects=list(bpy.context.scene.objects)
        # All nodes sharing a role can be drawn in a single glTF primitive.
        # Join only fragmented strokes/drops; keep the material surfaces editable.
        batches={}
        for ob in objects:
            key=ob.name.split(".")[0]
            batches.setdefault(key,[]).append(ob)
        for group in batches.values():
            if len(group)<2: continue
            bpy.ops.object.select_all(action='DESELECT')
            for ob in group: ob.select_set(True)
            bpy.context.view_layer.objects.active=group[0]
            bpy.ops.object.join()
        bpy.ops.object.select_all(action='DESELECT')
        bpy.context.scene["component"]=slug
        bpy.context.scene["anchor"]=anchor
        bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'blender'/(slug+'.blend')),compress=True)
        glb=ROOT/'models'/(slug+'.glb')
        # glTF directly multiplies COLOR_0 and baseColorFactor. The editable
        # Blender graph uses a MixRGB node for the same operation.
        for mat in bpy.data.materials:
            if mat.use_nodes and mat.name in {"WX_cloud","WX_storm","WX_smoke"}:
                base=mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"]
                for link in list(base.links): mat.node_tree.links.remove(link)
                base.default_value=mat.diffuse_color
        bpy.ops.export_scene.gltf(filepath=str(glb),export_format="GLB",export_yup=True,
                                  export_animations=False,export_cameras=False,export_lights=False,
                                  export_vertex_color="ACTIVE",export_all_vertex_colors=False)
        tri_count=0
        for ob in bpy.context.scene.objects:
            ob.data.calc_loop_triangles()
            tri_count+=len(ob.data.loop_triangles)
        points=[ob.matrix_world @ Vector(corner) for ob in bpy.context.scene.objects for corner in ob.bound_box]
        coords=[(p.x,p.z,-p.y) for p in points]
        extent=[[round(fn(p[i] for p in coords),3) for i in range(3)] for fn in (min,max)]
        stats.append(dict(id=slug,description=description,
                          glb=f"weather/models/{slug}.glb",source=f"weather/blender/{slug}.blend",
                          triangles=tri_count,boundsYUpMeters=extent,anchor=anchor,
                          materials=sorted(m.name for m in bpy.data.materials if m.users and m.name.startswith("WX_"))))
    (ROOT/"components.json").write_text(json.dumps({
        "pathBase":"planet-art/", "units":"meters","up":"+Y","flow":"+Z",
        "components":stats
    },indent=2)+"\n",encoding="utf8")


if __name__=="__main__":
    build()
