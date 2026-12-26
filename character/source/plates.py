"""Two compact inspection plates rendered directly from the saved master."""
import sys,math
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
sys.dont_write_bytecode=True
from review import *
from fitting import Pose

def plates(folder,scale=1.,samples=14):
    bpy.ops.wm.open_mainfile(filepath=str(BASE/'consort.blend'))
    scene=bpy.context.scene
    cam=scene.camera
    folder.mkdir(exist_ok=True,parents=True)
    scene.render.image_settings.file_format='JPEG'
    scene.render.image_settings.color_mode='RGB'
    scene.render.image_settings.quality=95
    scene.cycles.samples=samples
    def save(filename,width,height):
        scene.render.resolution_x=int(width*scale)
        scene.render.resolution_y=int(height*scale)
        scene.render.filepath=str(folder/(filename+'.jpg'))
        bpy.ops.render.render(write_still=True)
    values('LookRight=.62,Worry=.25,Smile=.05,MouthOpen=.07')
    focus=V((-.008,.0,1.588))
    direction=unit((-.423,-1.,.046))
    cam.location=focus+direction*1.62
    cam.rotation_euler=(-direction).to_track_quat('-Z','Y').to_euler()
    cam.data.type='PERSP'
    cam.data.lens=104.
    save('Portrait',920,1120)
    # Linked 3D instances make the pose and proportions identical in every view.
    values('')
    collection=bpy.data.collections['Plum in snow']
    layer=bpy.data.collections.new('Fitting room')
    scene.collection.children.link(layer)
    for x,a in [(-1.289,0.),(-.404,38.),(.395,90.),(1.191,180.)]:
        ob=bpy.data.objects.new('Turn '+str(a),None)
        layer.objects.link(ob)
        ob.instance_type='COLLECTION'
        ob.instance_collection=collection
        ob.location.x=x
        ob.rotation_euler.z=math.radians(a)
    scene.collection.children.unlink(collection)
    cam.location=(-.06,-4.2,.91)
    cam.rotation_euler=(pi/2,0.,0.)
    cam.data.type='ORTHO'
    cam.data.ortho_scale=3.464
    scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.409
    save('Turnaround',1856,1040)
def day(folder,scale=1.,samples=24):
    """One imported rig, seen at the four angles of the portrait sheet."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    model=BASE.parent/'public'/'models'/'consort-day.glb'
    bpy.ops.import_scene.gltf(filepath=str(model),merge_vertices=False,disable_bone_shape=True)
    scene=bpy.context.scene
    figure=bpy.data.collections.new('Day export')
    for ob in list(scene.objects):
        figure.objects.link(ob)
        for layer in tuple(ob.users_collection):
            if layer!=figure:layer.objects.unlink(ob)
    scene.collection.children.link(figure)
    cam=studio(scene,samples,scale)
    folder.mkdir(exist_ok=True,parents=True)
    position(scene,cam,'head',-35.,scale=scale)
    scene.render.filepath=str(folder/'Day.png')
    bpy.ops.render.render(write_still=True)
    for x,a in [(-.529,0.),(-.178,35.),(.173,90.),(.538,180.)]:
        ob=bpy.data.objects.new('Angle '+str(a),None)
        scene.collection.objects.link(ob)
        ob.instance_type='COLLECTION'
        ob.instance_collection=figure
        ob.location.x=x
        ob.rotation_euler.z=math.radians(a)
    scene.collection.children.unlink(figure)
    cam.location=(0.,-4.2,1.635)
    cam.rotation_euler=(pi/2,0.,0.)
    cam.data.ortho_scale=1.442
    scene.render.resolution_x=int(2696*scale)
    scene.render.resolution_y=int(740*scale)
    scene.render.image_settings.file_format='JPEG'
    scene.render.image_settings.color_mode='RGB'
    scene.render.image_settings.quality=96
    scene.render.filepath=str(folder/'Day-turn.jpg')
    bpy.ops.render.render(write_still=True)

if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    revised=args[:1]==['--day']
    if revised:args=args[1:]
    render_plates=day if revised else plates
    render_plates(Path(args[0]) if args else BASE/'views',
                  float(args[1]) if len(args)>1 else 1.,int(args[2]) if len(args)>2 else 24 if revised else 14)
