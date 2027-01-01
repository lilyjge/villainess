"""Compare evaluated master and a fresh import in neutral and bent poses."""
from math import radians
import bpy
from mathutils import Matrix
from mathutils.kdtree import KDTree


def sample():
    arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
    result = {}
    for state in ('neutral','curl'):
        if state == 'curl':
            for name,angle,axis in [('Hand_L',39,'Z'),('Half_Hand_L',19.5,'Z'),
                                    ('Index_L',62,'Z'),('Half_Index_L',31,'Z'),
                                    ('IndexMid_L',69,'Z'),('Half_IndexMid_L',34.5,'Z'),
                                    ('ThumbRay_R',18,'Y'),('Shin_R',23,'X'),
                                    ('Half_Shin_R',11.5,'X')]:
                bone = arm.pose.bones[name]
                bind = bone.bone.matrix_local.to_3x3().to_4x4()
                bone.matrix_basis = bind.inverted() @ Matrix.Rotation(radians(angle),4,axis) @ bind
        bpy.context.view_layer.update()
        deps = bpy.context.evaluated_depsgraph_get()
        points = {}
        for o in bpy.context.scene.objects:
            # Blender adds an unskinned Icosphere as the rig display shape.
            if o.type != 'MESH' or not any(m.type=='ARMATURE' for m in o.modifiers):
                continue
            evaluated = o.evaluated_get(deps)
            points[o.name] = [evaluated.matrix_world @ v.co for v in evaluated.data.vertices]
        result[state] = points
    return result


def farthest(a, b):
    tree = KDTree(len(b))
    for i,p in enumerate(b):
        tree.insert(p, i)
    tree.balance()
    dist,idx=max((tree.find(p)[2],i) for i,p in enumerate(a))
    if dist>.00005:print('outlier',idx,[round(v*1000,2) for v in a[idx]])
    return dist


def compare(out):
    bpy.ops.wm.open_mainfile(filepath=str(out / 'practice.blend'))
    master = sample()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(out / 'practice.glb'), merge_vertices=False)
    fresh = sample()
    for state,parts in master.items():
        assert set(parts) == set(fresh[state]), (sorted(parts), sorted(fresh[state]))
        for name, points in parts.items():
            imported = fresh[state][name]
            error = max(farthest(points, imported), farthest(imported, points))
            print('Vertex set deviation',state,name,round(error*1000,5),'mm')
            assert error < (.00001 if state=='neutral' else .0001), (state,name,error)
