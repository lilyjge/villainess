"""Portable painted silk, hair and iris maps derived from simple fields."""
from geometry import *
import zlib, struct

def png(path,pixels):
    data=np.clip(pixels+.5,0,255).astype(np.uint8)
    h,w,d=data.shape
    def block(label,payload):
        return struct.pack('!I',len(payload))+label+payload+struct.pack('!I',zlib.crc32(label+payload))
    lines=b''.join(b'\0'+row.tobytes() for row in data)
    path.write_bytes(b'\x89PNG\r\n\x1a\n'+block(b'IHDR',struct.pack('!2I5B',w,h,8,2,0,0,0))+block(b'IDAT',zlib.compress(lines,8))+block(b'IEND',b''))

def iris_map():
    # Shared UV square centered on each pupil, with glints in the same direction.
    y,x=np.mgrid[-32:32:384j,-40:40:480j]
    r=np.hypot(x,y)
    a=np.arctan2(x,y)
    def rgb(code):return np.array([int(code[i:i+2],16) for i in (0,2,4)])
    def lerp(c,d,t):return c+(d-c)*np.clip(t,0.,1.)[...,None]
    def soft(x):return np.clip(x*.5+.5,0.,1.)
    base=lerp(rgb('150f15'),rgb('704036'),soft((y-1.6)/11.))
    strokes=np.cos(63*a+.28*np.sin(10*a)+.43*np.sin(r))
    gold=np.exp(-((r-9.85)/2.15)**2)
    base+=((7*strokes+3.5*np.sin(88*a)+4*np.sin(21*a+1.8*np.sin(7*a)))*gold)[...,None]
    base=lerp(base,rgb('c78253'),.39*gold*soft((y-5)/4))
    base=lerp(base,rgb('2a191a'),soft((r-11.15)/1.3))
    base=lerp(base,rgb('130f14'),soft((7.26-r)/1.55))
    base=lerp(base,rgb('fff1e8'),soft((r-13.3)/.38))
    for dx,dy,w,h,t in [(-3.88,-3.85,1.49,1.55,1.),(-1.56,-5.35,.79,.68,.83),(4.98,4.63,.89,.82,.97),(-4.,8.5,1.06,.63,.64),(3.,-4.,.72,.67,.68)]:
        b=((x-dx)/w)**2+((y-dy)/h)**2
        base=lerp(base,rgb('fffdf6'),t*np.exp(-b**2))
    return base

def strands():
    v,u=np.mgrid[0:1:576j,0:1:896j]
    q=tau*(u+.008*np.sin(3*tau*u+tau*v)+.0025*np.cos(6*tau*u-3*tau*v))
    a=5*np.cos(7*q+.16*np.sin(3*q))+4*np.cos(21*q+.71*np.sin(7*q))
    a+=5.5*np.sin(51*q+.6*np.sin(q*13))+2.55*np.sin(84*q+1.4*np.cos(q*5.))
    a+=6.12*np.maximum(0.,np.sin(34*q+.37*np.sin(3.*q)))**8
    a+=np.cos(4*q)*np.cos(2*tau*v)*1.7
    a+=7.*np.maximum(0.,np.cos(2*q-.8))**3
    # Broken highlights follow the grain and stay attached while the head turns.
    glint=np.maximum(0.,np.cos(tau*(v-.28)+.29*np.sin(q*3)+.13*np.sin(q*11)))**16
    a=1.32*a+glint*(12.+10.*np.cos(17*q)+7.*np.sin(53*q))
    # Irregular thin strands pass in and out of the broader groups.
    for i,k in enumerate((59,103,117,156)):
        b=np.sin(k*q+.83*np.cos(2.*tau*v+.41*i)+np.sin(13*q+1.2*i))
        c=np.maximum(0.,np.cos((17-i)*q+1.6*np.sin(v*tau*2.)))**2
        a+=(12.+22.*c)*np.maximum(0.,b)**8-6.*np.maximum(0.,-b)**3
    b=np.array([34.,25.,27.])
    return b+a[...,None]*np.array([1.18,1.04,.98])

def gauze():
    y,x=np.mgrid[-.5:.5:512j,-.5:.5:512j]
    a=np.arctan2(y,x)
    r=np.hypot(x,y)
    value=np.zeros_like(x)
    # Jacquard tile with two rows of pointed buds, leaf veins and cloud scrolls.
    def brush(x,y,w):return np.exp(-((x/w)**2+(y/w)**2))
    for cx,cy in ((0.,0.),(-.5,-.5),(-.5,.5),(.5,.5),(.5,-.5)):
        h=x-cx; k=y-cy
        a=np.arctan2(h,k)
        r=np.hypot(h,k)
        q=.117+.065*np.cos(5*a-1.11*np.sin(5*a))
        for j in (0,.028,.063):
            value+=.9*np.exp(-((r-q-j)/.0055)**2)
        value+=np.exp(-((r-.038)/.0046)**2)
        for ang in (0.,pi*.5,pi,pi*1.5):
            u=(h*cos(ang)+k*sin(ang))-.303
            v=(-h*sin(ang)+k*cos(ang))
            s=np.hypot(u,v)
            phi=np.arctan2(v,u)
            value+=(np.maximum(0.,np.cos(46*s-1.94*phi))**8)*np.exp(-(s/.19)**4)
            t=u+.043*np.sin(18*v)
            value+=.85*np.exp(-(t/.0057)**2-(v/.17)**4)
    weft=1.22*np.sin((x+2*y)*tau*51)+.68*np.sin((3*x-y)*tau*38)
    result=245+7.*value+weft
    return np.stack((result,result,result),axis=2)

def materials():
    maps={}
    folder=BASE/'source'/'textures'
    folder.mkdir(exist_ok=True)
    for name,func in [('Amber',iris_map),('Watered silk',gauze),('Glossed locks',strands)]:
        path=folder/(name+'.png')
        if not path.exists() or path.stat().st_mtime < Path(__file__).stat().st_mtime:png(path,func())
        im=bpy.data.images.load(str(path))
        im.pack()
        maps[name]=im
    result={}
    for name,r,m,img in [('Skin',.67,0,None),('Face',.61,0,None),('Iris',.54,0,'Amber'),
                         ('Hair',.616,0,'Glossed locks'),('Fabric',.76,0,'Watered silk'),
                         ('Gold',.295,.57,None),('Thread',.53,.04,None),('Jade',.264,.105,None)]:
        mat=bpy.data.materials.new(name)
        result[name]=mat
        mat.use_nodes=True
        mat.use_backface_culling=False
        tree=mat.node_tree
        main=tree.nodes.get('Principled BSDF')
        main.inputs['Roughness'].default_value=r
        main.inputs['Metallic'].default_value=m
        c=tree.nodes.new('ShaderNodeVertexColor')
        c.layer_name='Pigment';c.location=(-680,250)
        src=c.outputs['Color']
        if img:
            tex=tree.nodes.new('ShaderNodeTexImage')
            tex.image=maps[img]
            tex.location=(-680,-100)
            mul=tree.nodes.new('ShaderNodeMixRGB');mul.location=(-300,240)
            mul.blend_type='MULTIPLY'
            mul.inputs[0].default_value=1.
            tree.links.new(src,mul.inputs[1])
            tree.links.new(tex.outputs[0],mul.inputs[2])
            src=mul.outputs[0]
        tree.links.new(src,main.inputs['Base Color'])
    return result
