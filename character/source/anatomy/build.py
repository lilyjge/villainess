"""Build only the practice body. Run through scripts/anatomy-model.mjs."""
import json
import sys
from pathlib import Path
import bpy

here = Path(__file__).resolve().parent
sys.path[:0] = [str(here), str(here.parent)]
from surface import armature, index
import hands
import practice
from paint import crease_map
from verify import compare

out = Path(sys.argv[-1])
data = json.loads((out / 'bind.json').read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.unit_settings.system = 'METRIC'
index(data['root'])
for s in (1, -1):
    hands.build(data, s)
practice.build(data)
arm = armature()
for surface in (hands.skin, hands.nails, *practice.surfaces):
    surface.write(arm)
bpy.context.view_layer.update()
crease_map(bpy.data.meshes['Palms'])
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(out / 'practice.blend'), compress=True)
# Freeze smoothing for the portable copy. Keep all control loops editable
# and the rig intact in the master.
for obj in list(bpy.context.scene.objects):
    for mod in list(obj.modifiers):
        if mod.type == 'SUBSURF':
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.modifier_apply(modifier=mod.name)
    if obj.type == 'MESH':
        print(obj.name, len(obj.data.vertices), 'vertices')
        # Catmull-Clark may leave a weight one float above unity.
        # Use the same four-influence budget on every exported vertex.
        for v in obj.data.vertices:
            groups = sorted(((g.weight,g.group) for g in v.groups if g.weight>1e-6), reverse=True)[:4]
            total = sum(w for w,_ in groups)
            assert total > 0
            replace = len(groups) != len(v.groups) or abs(total-1) > 1e-7 or groups[0][0] > 1
            if replace:
                for k in [g.group for g in v.groups]:
                    obj.vertex_groups[k].remove([v.index])
                for w,k in groups:
                    obj.vertex_groups[k].add([v.index], w/total, 'REPLACE')
        if obj.data.validate(verbose=True):
            raise RuntimeError('Invalid export geometry: ' + obj.name)
bpy.ops.export_scene.gltf(
    filepath=str(out / 'practice.glb'), export_format='GLB', export_yup=True,
    export_vertex_color='ACTIVE', export_texcoords=True, export_normals=True,
    export_materials='EXPORT', export_animations=False, export_lights=False,
    export_cameras=False, export_skins=True, export_influence_nb=4,
    export_def_bones=False, export_leaf_bone=False, export_morph=False,
    export_rest_position_armature=True, export_apply=False, use_selection=False)

compare(out)
