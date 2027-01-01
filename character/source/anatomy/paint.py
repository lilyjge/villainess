"""Small procedural crease map in rest-space millimetres, packed in the master."""
import bpy
import numpy as np
from surface import origin, world


def crease_map(mesh):
    w, h = 512, 512
    t, z = np.meshgrid(np.linspace(-41,139,h), np.linspace(-90,90,w), indexing='ij')
    ink = np.zeros_like(t)
    def fold(distance, position, lo, hi, strength=.27, radius=.43):
        fade = np.clip((position-lo)/6,0,1)*np.clip((hi-position)/6,0,1)
        valley = np.exp(-(distance/radius)**2) + .38*np.exp(-(distance/(radius*2.6))**2)
        light = np.exp(-((distance-1.05)/.7)**2)
        ink[:] += strength*fade*(valley-.21*light)
    fold(t-68-.28*z-.006*z*z+.51*np.sin(z/5),z,-35,17)
    fold(t-52-.47*z-.003*z*z+.51*np.sin(z/6),z,-24,26,.243)
    fold(z-1-.016*(t-29)**2,t,1,66,.245)
    fold(z+2-.016*(t-29)**2,t,19,51,.082)
    fold(t+1-.004*z*z,z,-24,24,.193)
    fold(t+6-.002*z*z,z,-16,21,.136,.35)
    fold(t-19-.23*z,z,-18,4,.117,.36)
    for width,y in [(-27,86),(-10,95),(8.5,99),(27,101)]:
        fold(t-y-.04*(z-width)**2,z,width-8,width+8,.255)
    color=np.ones((h,w,4),np.float32)
    color[:,:,:3] -= np.clip(ink[:,:,None],0,.47)*np.array([.218,.456,.53])
    image=bpy.data.images.new('Thenar folds',width=w,height=h,alpha=False)
    image.pixels.foreach_set(color.ravel())
    image.pack()

    uv=mesh.uv_layers.new(name='Palm folds')
    for poly in mesh.polygons:
        s = 1 if poly.center.x>0 else -1
        wrist=world(origin['Hand_L' if s==1 else 'Hand_R'])
        for li in poly.loop_indices:
            v=mesh.vertices[mesh.loops[li].vertex_index]
            p=(v.co-wrist)*1000
            # A seam along the lateral edge. Dorsal faces sample blank paper.
            if poly.normal.x*s<-.18 and -s*poly.center.x>=-s*wrist.x-.001:
                # The long forearm extends beyond this palm-sized atlas.
                # Keep both ends on unmarked texels even in repeat samplers.
                vertical = max(.01, min(.99, (41-p.z)/180))
                uv.data[li].uv=(.5-p.y/180, vertical)
            else:
                uv.data[li].uv=(.92,.42)
    tree=mesh.materials[0].node_tree
    shader=tree.nodes.get('Principled BSDF')
    tint=next(n for n in tree.nodes if n.type=='VERTEX_COLOR')
    tint.location=(-640,280)
    tex=tree.nodes.new('ShaderNodeTexImage')
    tex.image=image
    tex.extension='EXTEND'
    tex.location=(-660,30)
    mul=tree.nodes.new('ShaderNodeMixRGB')
    mul.location=(-300,240)
    mul.blend_type='MULTIPLY'
    mul.inputs[0].default_value=1
    tree.links.new(tint.outputs['Color'],mul.inputs[1])
    tree.links.new(tex.outputs['Color'],mul.inputs[2])
    tree.links.new(mul.outputs[0],shader.inputs['Base Color'])
