"""Render the sample assembly from the exported GLBs, without modifying asset sources."""
import math
from pathlib import Path
import bpy
from mathutils import Vector, Quaternion

R = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)

def place(cat, name, pos, scale=1, turn=0, remove=()):
    src=R/'GLB'/cat/(name+'.glb')
    prior=set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(src))
    children=set(bpy.data.objects)-prior
    wrap=bpy.data.objects.new(name,None)
    bpy.context.collection.objects.link(wrap)
    for obj in children:
        if obj.parent not in children:
            obj.parent=wrap
        if any(t in obj.name for t in remove):
            obj.hide_render=True
    wrap.location=pos
    wrap.scale=(scale,)*3
    wrap.rotation_euler.z=turn
    return children

# One deterministic juxtaposition from the modular catalog, not a fixed level.
place('Interiors','bedroom_tidechamber',(0,0,0),remove=('Ceiling','East ·','South ·'))
place('Architecture','gallery_of_sleep',(0,6,0))
nodes=place('Architecture','lunar_latch',(0,4,0))
hinge=next(o for o in nodes if 'HINGE' in o.name)
hinge.rotation_mode='QUATERNION'
hinge.rotation_quaternion=Quaternion((0,0,1),math.radians(95))@hinge.rotation_quaternion
place('Environments','env_lodestar_island_01',(0,12,0))
place('Nature','vesper_fan_tree',(-2.4,13.5,0),.64, .4)
place('Nature','spiral_shelf_cypress',(-2.3,11,0),.41, .2)
place('Nature','hushbell_flora',(2.8,10.2,0),.65,-.55)
place('Nature','hushbell_flora',(3.2,11.05,0),.45,1.35)
place('Landmarks','lm_unwound_threshold',(0,14.2,0),.73)
place('Landmarks','lm_lunar_astrolabe',(-4.5,16.4,4.15),.51,.2)
for category,id,pos,scale,turn in [
 ('DreamObjects','dream_clock_melting_mantel',(-2.4,-2.4,.56),.6,0),
 ('Interiors','bed_fancrest',(-2.1,.4,0),1,1.5708),
 ('Interiors','nightstand_brassline',(-2.65,-2.2,0),1,0),
 ('DreamObjects','dream_clock_split_ring',(2.5,12.3,0),1.1,0)]:
    if (R/'GLB'/category/(id+'.glb')).exists():place(category,id,pos,scale,turn)

def aim(o,target):
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
def area(name,loc,target,energy,color,size):
    light=bpy.data.lights.new(name,'AREA')
    light.energy=energy
    light.color=color
    light.shape='DISK'
    light.size=size
    o=bpy.data.objects.new(name,light)
    bpy.context.collection.objects.link(o)
    o.location=loc
    aim(o,target)
def point(name,loc,energy,color):
    light=bpy.data.lights.new(name,'POINT')
    light.energy=energy
    light.color=color
    light.shadow_soft_size=.75
    o=bpy.data.objects.new(name,light)
    bpy.context.collection.objects.link(o)
    o.location=loc
world=bpy.data.worlds.new('Night Ink')
world.use_nodes=True
world.node_tree.nodes['Background'].inputs['Color'].default_value=(.032,.018,.066,1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value=.48
s=bpy.context.scene;s.world=world
area('Key', (2,-5,19),(0,6,0),2550,(.73,.73,1),11)
area('Lilac fill',(8,15,13),(0,10,2),2050,(.66,.53,1),10)
area('Cyan edge',(-8,11,9),(0,11,0),1500,(.38,.89,1),8)
point('Bedside embers',(1.3,-1.7,2),145,(1,.65,.38))
cam=bpy.data.cameras.new('Route view')
co=bpy.data.objects.new('Route view',cam);bpy.context.collection.objects.link(co)
co.location=(20,-14,18)
aim(co,(0,7,2.8))
cam.type='ORTHO';cam.ortho_scale=25.5
s.camera=co
s.render.engine='CYCLES';s.cycles.samples=64;s.cycles.use_denoising=False
s.render.resolution_x=1200;s.render.resolution_y=840;s.render.resolution_percentage=100
s.render.image_settings.file_format='PNG'
s.render.filepath=str(R/'Previews'/'example_linked_dream.png')
s.view_settings.view_transform='AgX'
s.render.threads_mode='FIXED';s.render.threads=2
bpy.ops.render.render(write_still=True)
