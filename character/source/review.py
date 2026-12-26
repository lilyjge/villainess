"""Matched stills for the native master and for a fresh glTF import."""
import sys, argparse, time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
sys.dont_write_bytecode=True
from geometry import *

def studio(scene,samples=4,scale=1.,transparent=False):
    previous=bpy.data.collections.get('Portrait studio')
    if previous:
        for ob in list(previous.objects):bpy.data.objects.remove(ob,do_unlink=True)
        bpy.data.collections.remove(previous)
    scene.render.engine='CYCLES'
    scene.cycles.device='CPU'
    scene.cycles.samples=samples
    scene.cycles.max_bounces=4
    scene.cycles.diffuse_bounces=1
    scene.cycles.glossy_bounces=2
    scene.cycles.use_denoising=True
    scene.cycles.use_adaptive_sampling=False
    scene.render.film_transparent=transparent
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGBA'
    scene.view_settings.exposure=0.
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    world=bpy.data.worlds.new('Apricot silk')
    scene.world=world
    world.use_nodes=True
    tree=world.node_tree
    backdrop=tree.nodes.get('Background')
    backdrop.inputs['Color'].default_value=(.86,.88,1.,1)
    backdrop.inputs['Strength'].default_value=.357
    ray=tree.nodes.new('ShaderNodeLightPath')
    ray.location=(-380,210)
    paper=tree.nodes.new('ShaderNodeBackground');paper.location=(-90,230)
    paper.inputs['Color'].default_value=(1.,.735,.585,1.)
    paper.inputs['Strength'].default_value=2.33
    mixshader=tree.nodes.new('ShaderNodeMixShader');mixshader.location=(249,0)
    tree.links.new(ray.outputs['Is Camera Ray'],mixshader.inputs[0])
    tree.links.new(backdrop.outputs[0],mixshader.inputs[1])
    tree.links.new(paper.outputs[0],mixshader.inputs[2])
    output=tree.nodes.get('World Output');output.location=(545,0)
    tree.links.new(mixshader.outputs[0],output.inputs[0])
    collection=bpy.data.collections.new('Portrait studio')
    scene.collection.children.link(collection)
    def soft(name,p,focus,power,size,col):
        lamp=bpy.data.lights.new(name,'AREA')
        lamp.energy=power
        lamp.shape='DISK'
        lamp.size=size
        lamp.color=col
        obj=bpy.data.objects.new(name,lamp)
        collection.objects.link(obj)
        obj.location=p
        obj.rotation_euler=(V(focus)-V(p)).to_track_quat('-Z','Y').to_euler()
        return obj
    soft('Winter light',(-1.56,-2.03,2.91),(0,0,1.12),102.,2.1,(1.,.842,.739))
    soft('Window',(1.77,-1.61,1.67),(0,0,1.17),47.,1.72,(1.,.94,.89))
    soft('Rim',(1.09,1.41,2.46),(0.,0.,1.26),93.,1.65,(1.,.805,.676))
    soft('Overhead',(-.73,.86,2.94),(0.,0.,1.31),51.,1.61,(1.,.92,.886))
    cam=bpy.data.objects.new('Portrait camera',bpy.data.cameras.new('Portrait camera'))
    collection.objects.link(cam)
    scene.camera=cam
    cam.data.clip_start=.005
    cam.data.clip_end=100.
    cam.data.type='ORTHO'
    return cam

def position(scene,cam,framing='body',yaw=0,tilt=0,scale=1,ortho=True):
    if framing=='body':focus,size,w,h=(0,.0,.91),1.903,472,936
    elif framing=='head':focus,size,w,h=(0,.018,1.635),.396,660,740
    elif framing=='face':focus,size,w,h=(0,-.056,1.607),.233,700,704
    elif framing=='mid':focus,size,w,h=(0,0,1.214),.923,840,840
    elif framing=='cuff':focus,size,w,h=(.26,-.031,.868),.543,594,673
    elif framing=='hand':focus,size,w,h=(.323,-.079,.858),.204,590,640
    elif framing=='shoe':focus,size,w,h=(0,-.072,.104),.41,740,448
    elif framing=='bust':focus,size,w,h=(0,0,1.45),.791,714,831
    else:raise ValueError(framing)
    scene.render.resolution_percentage=100
    scene.render.resolution_x=int(w*scale)
    scene.render.resolution_y=int(h*scale)
    a=math.radians(yaw)
    b=math.radians(tilt)
    cam.data.type='ORTHO' if ortho else 'PERSP'
    cam.data.ortho_scale=size
    cam.data.lens=81.
    dist=4.3 if ortho else size*cam.data.lens/cam.data.sensor_width
    cam.location=V(focus)+V((sin(a)*cos(b),-cos(a)*cos(b),sin(b)))*dist
    cam.rotation_euler=(V(focus)-cam.location).to_track_quat('-Z','Y').to_euler()

def appearance(mode):
    if mode=='clay':
        mat=bpy.data.materials.new('Porcelain clay')
        mat.diffuse_color=(.68,.58,.475,1.)
        mat.use_nodes=True
        shader=mat.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Base Color'].default_value=(.62,.514,.455,1.)
        shader.inputs['Roughness'].default_value=.773
        for ob in bpy.context.scene.objects:
            if ob.type=='MESH':
                for slot in ob.material_slots:slot.material=mat
    if mode=='flat':
        for mat in bpy.data.materials:
            if not mat.use_nodes:continue
            tree=mat.node_tree
            source=tree.nodes.get('Principled BSDF')
            if not source:continue
            output=tree.nodes.get('Material Output')
            if not output:continue
            em=tree.nodes.new('ShaderNodeEmission')
            base=source.inputs['Base Color']
            if base.links:tree.links.new(base.links[0].from_socket,em.inputs[0])
            else:em.inputs[0].default_value=base.default_value
            tree.links.new(em.outputs[0],output.inputs[0])
        bpy.context.scene.view_settings.view_transform='Standard'
        bpy.context.scene.view_settings.look='None'
        bpy.context.scene.cycles.use_denoising=False
        bpy.context.scene.cycles.samples=2

def values(spec):
    changes={k:float(v) for k,v in (c.split('=') for c in spec.split(',') if c)}
    rig=bpy.data.objects.get('Consort')
    via_properties=rig is not None and 'Blink' in rig
    for ob in bpy.context.scene.objects:
        if ob.type!='MESH' or not ob.data.shape_keys:continue
        for key in ob.data.shape_keys.key_blocks[1:]:
            if via_properties:rig[key.name]=changes.get(key.name,0.)
            else:key.value=changes.get(key.name,0.)
    if via_properties:rig.update_tag()
    bpy.context.view_layer.update()

def render(args):
    if args.model.suffix.lower()=='.glb':
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(args.model),merge_vertices=False,disable_bone_shape=True)
    else:bpy.ops.wm.open_mainfile(filepath=str(args.model))
    scene=bpy.context.scene
    cam=studio(scene,args.samples,args.scale,args.transparent)
    appearance(args.mode)
    args.out.mkdir(parents=True,exist_ok=True)
    for spec in args.views:
        name,angle,*mods=spec.split('/')
        tilt=float(mods[0]) if mods else 0
        expr=mods[1] if len(mods)>1 else ''
        label=mods[2] if len(mods)>2 else name+angle
        values(expr)
        if len(mods)>3:
            from fitting import Pose
            rig=Pose()
            strength=float(mods[4]) if len(mods)>4 else 1.
            yaw=float(mods[5]) if len(mods)>5 else 1.09
            rig.fit(mods[3],strength,yaw)
        position(scene,cam,name,float(angle),tilt,args.scale,not args.perspective)
        scene.render.filepath=str(args.out/(label+'.png'))
        bpy.ops.render.render(write_still=True)
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('out',type=Path)
    p.add_argument('views',nargs='+')
    p.add_argument('--model',type=Path,default=BASE/'consort-day.blend')
    p.add_argument('--mode',default='studio')
    p.add_argument('--samples',type=int,default=4)
    p.add_argument('--scale',type=float,default=1.)
    p.add_argument('--perspective',action='store_true')
    p.add_argument('--transparent',action='store_true')
    render(p.parse_args(sys.argv[sys.argv.index('--')+1:]))
