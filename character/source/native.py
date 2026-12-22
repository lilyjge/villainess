"""Authoring controls added after GLB export. No startup scripts are needed."""
from geometry import *
from review import position,studio

CONTROLS={
    'Blink':'Close the eyelids while retaining the chosen gaze.',
    'LookLeft':'Move both eyes to her left.',
    'LookRight':'Move both eyes to her right.',
    'LookUp':'Raise her gaze.',
    'LookDown':'Lower her gaze.',
    'Smile':'Lift the mouth corners and lower lids.',
    'Worry':'Raise the inner brow and soften the mouth.',
    'Angry':'Draw the brow inward and narrow the eyes.',
    'Surprise':'Lift the brow and open the eyes.',
    'MouthOpen':'Part the lips. Combine with Worry or Surprise.',
    'Pinch_L':'Close the left fingertips around Grip_L.',
    'Pinch_R':'Close the right fingertips around Grip_R.'
}

def prepare(character):
    scene=bpy.context.scene
    camera=studio(scene,32)
    position(scene,camera,'body',-17,1.65,1.78,False)
    scene.render.resolution_x=1080
    scene.render.resolution_y=1920
    camera.location=(camera.location-V((0,0,.91)))*1.047+V((0,0,.889))
    scene.view_settings.view_transform='Khronos PBR Neutral'
    scene.view_settings.look='None'
    scene.view_settings.exposure=-.53
    scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value=.34
    scene.render.filepath='//views/Full figure.png'
    # The same property animates every associated shape key. Blender stores
    # native single-property drivers, independent of these authoring scripts.
    for name,desc in CONTROLS.items():
        character[name]=0.
        character.id_properties_ui(name).update(description=desc,min=0.,max=1.,soft_min=0.,soft_max=1.,precision=3,default=0.)
    for mesh in character.children:
        if mesh.type!='MESH' or not mesh.data.shape_keys:continue
        for key in mesh.data.shape_keys.key_blocks[1:]:
            d=key.driver_add('value').driver
            d.type='AVERAGE'
            var=d.variables.new()
            var.name='value'
            var.type='SINGLE_PROP'
            var.targets[0].id=character
            var.targets[0].data_path='["'+key.name+'"]'
    text=bpy.data.texts.new('Start here')
    text.write("""PLUM IN SNOW

Select the Consort armature. In Object Properties, open Custom Properties
to find the expression sliders. All controls start at zero. Set Blink to 1
to close the lids. Try LookRight 0.78, Worry 0.42 and MouthOpen 0.15.

Enable Viewport Overlays to see the guide bones. In Pose Mode, use the
Motion, Sleeves and drape, Gestures, and Jewelry bone collections.
Grip_L and Grip_R are attachment markers. Cuff bones can keep the loose
parts of the sleeves vertical while the forearms lift.

The character collection contains nine editable mesh objects. Each
Study group selects a named garment layer, clump, ornament or feature
in Edit Mode. Pigment stores colour on the vertices. Amber, Watered silk
and Glossed locks are packed maps. The Portrait studio collection
contains a full-body camera and soft lights.

The rest skeleton, weights, UV maps and shape keys are shared with
the browser export. Browser actions and secondary motion are separate.
""")
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                space=area.spaces.active
                space.overlay.show_overlays=False
                space.region_3d.view_rotation=Quaternion(X,pi/2)
                space.region_3d.view_distance=2.52
                space.region_3d.view_location=(0,0,.912)
                space.region_3d.view_perspective='ORTHO'
                space.clip_start=.004
                space.clip_end=100.
                if screen.name.startswith('Layout'):
                    space.shading.type='MATERIAL'
                    space.shading.use_scene_world=False
                    space.shading.use_scene_lights=False
                    space.shading.studiolight_background_alpha=.0
            elif area.type=='PROPERTIES' and screen.name.startswith('Layout'):
                area.spaces.active.context='OBJECT'
            elif area.type=='TEXT_EDITOR':area.spaces.active.text=text
    bpy.context.view_layer.update()
