"""Create the editable character and its portable skin. Run inside Blender."""
import sys, argparse, struct
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
sys.dont_write_bytecode=True
from geometry import *
import rig, pigments, body, tailoring, portrait, coiffure

def export(glb):
    glb.parent.mkdir(parents=True,exist_ok=True)
    staging=glb.with_suffix('.building.glb')
    status=bpy.ops.export_scene.gltf(
        filepath=str(staging),export_format='GLB',export_yup=True,export_vertex_color='ACTIVE',
        export_texcoords=True,export_normals=True,export_materials='EXPORT',
        export_animations=False,export_lights=False,export_cameras=False,
        export_skins=True,export_influence_nb=4,export_def_bones=False,export_leaf_bone=False,
        export_morph=True,export_morph_normal=False,export_try_sparse_sk=True,
        export_rest_position_armature=True,export_apply=False,use_selection=False)
    assert 'FINISHED' in status
    with staging.open('rb') as stream:
        magic,v,sz,n,kind=struct.unpack('<5I',stream.read(20))
        data=json.loads(stream.read(n))
    print('GLB',sz,'bytes',len(data['skins']),'skins',len(data['meshes']),'meshes',
          len(data['skins'][0]['joints']),'joints',len(data.get('images',[])),'images')
    for mesh in data['meshes']:
        p=mesh['primitives'][0]
        print(mesh['name'],data['accessors'][p['indices']]['count']//3,'triangles',p['attributes'].keys())
    assert all('COLOR_0' in p['attributes'] for m in data['meshes'] for p in m['primitives'])
    assert len(data.get('images',[]))==3
    assert all(not any(m.get('weights',[])) for m in data['meshes']), 'Non-neutral morph defaults'
    staging.replace(glb)

def build(args):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.unit_settings.system='METRIC'
    coll=bpy.data.collections.new('Plum in snow')
    scene.collection.children.link(coll)
    character=rig.create(coll)
    colors=pigments.materials()
    body.build()
    tailoring.build()
    portrait.build()
    coiffure.build()
    for p in PARTS.values():p.write(character,colors[p.material],coll)
    bpy.context.view_layer.update()
    if args.glb:export(args.glb)
    character.select_set(True)
    bpy.context.view_layer.objects.active=character
    if args.blend:
        from native import prepare
        prepare(character)
        bpy.context.preferences.filepaths.save_version=0
        bpy.ops.wm.save_as_mainfile(filepath=str(args.blend),compress=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--glb',type=Path,default=BASE.parent/'public'/'models'/'consort-day.glb')
    parser.add_argument('--blend',type=Path,default=BASE/'consort-day.blend')
    parser.add_argument('--blend-only',action='store_true')
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
    if args.blend_only:args.glb=None
    build(args)
