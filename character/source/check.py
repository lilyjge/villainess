"""Open both deliverables in fresh scenes and exercise the character controls."""
import sys,struct
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
sys.dont_write_bytecode=True
from review import values
from native import CONTROLS
from fitting import Pose
from geometry import *

def audit_binary(path):
    payload=path.read_bytes()
    magic,version,size,n,kind=struct.unpack_from('<5I',payload)
    assert (magic,version,size,kind)==(0x46546c67,2,len(payload),0x4e4f534a)
    gltf=json.loads(payload[20:20+n])
    length,kind=struct.unpack_from('<II',payload,20+n)
    assert kind==0x004e4942 and length+28+n==len(payload)
    assert len(gltf['skins'])==1 and len(gltf['skins'][0]['joints'])==51
    assert len(gltf['images'])==3 and all('bufferView' in a for a in gltf['images'])
    assert all(not any(a.get('weights',[])) for a in gltf['meshes'])
    assert not gltf.get('animations')
    def get(i):
        a=gltf['accessors'][i]
        count=a['count']
        view=gltf['bufferViews'][a['bufferView']]
        w={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        dtype={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]
        start=28+n+view.get('byteOffset',0)+a.get('byteOffset',0)
        out=np.frombuffer(payload,dtype,count*w,start).reshape(count,w)
        if a.get('normalized'):out=out.astype(float)/np.iinfo(dtype).max
        assert np.isfinite(out).all()
        return out
    total=verts=0
    morphs=[]
    for mesh in gltf['meshes']:
        assert len(mesh['primitives'])==1
        p=mesh['primitives'][0]
        idx=get(p['indices']).ravel()
        attrib={k:get(i) for k,i in p['attributes'].items()}
        assert {'POSITION','NORMAL','TEXCOORD_0','COLOR_0','JOINTS_0','WEIGHTS_0'}<=set(attrib)
        pos=attrib['POSITION']
        wt=attrib['WEIGHTS_0']
        assert idx.min()>=0 and idx.max()<len(pos) and len(idx)%3==0
        assert wt.shape==(len(pos),4) and np.allclose(wt.sum(axis=1),1.,atol=2e-5)
        assert attrib['JOINTS_0'].max()<51 and wt.min()>=0.
        names=mesh.get('extras',{}).get('targetNames',[])
        assert len(names)==len(p.get('targets',[]))
        morphs+=names
        total+=len(idx)//3
        verts+=len(pos)
    assert set(morphs)==set(CONTROLS)
    print(f'Portable asset: {size:,} bytes, {total:,} triangles, {verts:,} split vertices, {len(morphs)} morph slots.')
    return total

def inspect(path,portable=False):
    if portable:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(path),merge_vertices=False,disable_bone_shape=True)
    else:bpy.ops.wm.open_mainfile(filepath=str(path))
    objects=list(bpy.context.scene.objects)
    meshes=[ob for ob in objects if ob.type=='MESH']
    rigs=[ob for ob in objects if ob.type=='ARMATURE']
    assert len(meshes)==9 and len(rigs)==1
    rig=rigs[0]
    assert all(n in rig.data.bones for n in ('Head','Hips','Cuff_L','Grip_R','Toe_L','ThumbTip_R','Hem_L'))
    tri=0
    keys=0
    for ob in meshes:
        assert ob.data.uv_layers and ob.data.color_attributes
        assert any(m.type=='ARMATURE' and m.object==rig for m in ob.modifiers)
        assert ob.data.validate(clean_customdata=False)==False
        ob.data.calc_loop_triangles()
        tri+=len(ob.data.loop_triangles)
        if ob.data.shape_keys:
            keys+=len(ob.data.shape_keys.key_blocks)-1
    assert keys==13
    if not portable:
        assert all(i.packed_file for i in bpy.data.images if i.source=='FILE')
        assert bpy.context.scene.camera is not None
        # Test an isolated artwork edit and a reset without saving either.
        ob=bpy.data.objects['Nephrite']
        group=ob.vertex_groups['Study • Carved plum']
        ids=[v.index for v in ob.data.vertices if any(a.group==group.index for a in v.groups)]
        assert len(ids)>50
        original=[ob.data.vertices[i].co.copy() for i in ids]
        for i,p in zip(ids,original):ob.data.vertices[i].co=p+Z*.002
        ob.data.update()
        assert abs(ob.data.vertices[ids[0]].co.z-original[0].z-.002)<.000001
        for i,p in zip(ids,original):ob.data.vertices[i].co=p
        ob.data.update()
    def evaluated():
        deps=bpy.context.evaluated_depsgraph_get()
        result={}
        for ob in meshes:
            o=ob.evaluated_get(deps)
            cols=np.empty(len(o.data.vertices)*3,np.float32)
            o.data.vertices.foreach_get('co',cols)
            assert np.isfinite(cols).all()
            result[ob.name]=cols.reshape(-1,3)
        return result
    neutral=evaluated()
    allpoints=np.concatenate(list(neutral.values()),axis=0)
    print(f'Scene {path.name}: {len(rig.data.bones)} bones, {tri:,} triangles, {len(allpoints):,} vertices.')
    print('Bounding box (m)',allpoints.min(axis=0),allpoints.max(axis=0))
    assert abs(allpoints[:,2].min())<.0002 and 1.78<allpoints[:,2].max()<1.86
    for key in CONTROLS:
        values(key+'=0.81')
        expr=evaluated()
        movement=max(np.linalg.norm(expr[name]-neutral[name],axis=1).max() for name in neutral)
        assert movement>.00015, (key,movement)
    values('LookRight=.78,Worry=.28')
    look=evaluated()
    values('LookRight=.78,Worry=.28,Blink=1')
    blink=evaluated()
    values('LookRight=.78,Worry=.28,Blink=0')
    reopened=evaluated()
    assert sum(not np.allclose(look[k],blink[k]) for k in look)==2
    assert all(np.allclose(look[k],reopened[k]) for k in look)
    values('')
    if not portable:
        for style in ('bow','greet','offer','listen','step','high','squat'):
            for strength in (.33,.71,1.):
                pose=Pose()
                pose.fit(style,strength)
                moved=evaluated()
                assert any(not np.allclose(moved[k],neutral[k]) for k in neutral)
        Pose().update()
        for key,pts in evaluated().items():assert np.allclose(pts,neutral[key],atol=.000002)
    return tri

if __name__=='__main__':
    glb=BASE.parent/'public'/'models'/'consort-day.glb'
    native=BASE/'consort-day.blend'
    assert audit_binary(glb)==inspect(native)==inspect(glb,True)
    print('Validated native controls, a reversible plum edit, pose samples and the imported skin.')
