"""A small deformation skeleton. Joint locations in metres use glTF axes."""
from geometry import *

PALM=unit((.295,-.142,1.))
ACROSS=unit((0,1.,.142))
BACK=ACROSS.cross(PALM)
wrist=drawing(.304,.914,.074)

def handpoint(s,t,h,d): return right(wrist+PALM*t+ACROSS*h+BACK*d,s)
# The pinch contact lies midway between thumb and index fingertip pads.
def contact(s):return handpoint(s,49.,-11.,-13.5)

finger_data=[
    ('Index',27.4,-9.0,29.0,3.15,-1.65),
    ('Middle',29.,-2.95,31.1,3.3,-.35),
    ('Ring',28.,3.35,29.5,3.05,1.5),
    ('Little',24.7,9.05,24.8,2.60,3.1)]
def digit(s,i,u,grip=False):
    if i<0:
        p=thumb_closed(u) if grip else thumb(u)
        return handpoint(s,*p)
    name,start,h,length,r,spread=finger_data[i]
    d=.89-1.1*(i-1.5)**2*.32
    t=start+length*u
    a=h+spread*u
    dh=d+1.24*sin(3.15*u)-(4.+1.85*i)*u*u
    if grip:
        if i==0:
            t-=6.2*u*u
            a-=.2*u
            dh-=7.27*u*u
        else:
            t-=(5.+i)*u*u
            dh-=6.5*u*u
    return handpoint(s,t,a,dh)
thumb=Curve([(0,7,-5.1,-1.),(.28,14.5,-8.6,-4.),(.54,23.,-12.,-6.9),(.76,31.,-14.,-8.7),(1.,39.9,-14.5,-9.6)])
thumb_closed=Curve([(0,7,-5.1,-1.),(.28,14.9,-8.4,-4.),(.54,25.,-10.8,-8.5),(.76,34.,-11.7,-13.1),(1.,45.6,-11.65,-14.65)])

def create(collection):
    data=bpy.data.armatures.new('Consort')
    rig=bpy.data.objects.new('Consort',data)
    collection.objects.link(rig)
    rig.show_in_front=False
    data.display_type='STICK'
    bpy.context.view_layer.objects.active=rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    def link(n,h,t,p=None,deform=True):
        b=data.edit_bones.new(n)
        b.head=world(h)
        b.tail=world(t)
        b.use_deform=deform
        if p:b.parent=data.edit_bones[p]
        # Keep the same local X direction on vertical and mirrored limbs.
        d=unit(b.tail-b.head)
        z=X.cross(d)
        if z.length>.15:b.align_roll(unit(z))
        return b
    def limb(n,h,t,p=None,deform=True):
        return link(n,drawing(*h),drawing(*t),p,deform)
    limb('Root',(0,0,0),(0,.13,0))
    limb('Hips',(0,.977,0),(0,1.083,0),'Root')
    limb('Spine',(0,1.083,0),(0,1.203,0),'Hips')
    limb('Chest',(0,1.203,0),(0,1.422,.003),'Spine')
    limb('Neck',(0,1.422,.003),(0,1.52,.016),'Chest')
    limb('Head',(0,1.52,.016),(0,1.706,.016),'Neck')
    limb('Skirt',(0,1.142,0),(0,.54,0),'Hips')
    for s in [1,-1]:
        a=side(s)
        cl=(s*.035,1.405,0); shoulder=(s*.123,1.37,0); elbow=(s*.205,1.125,.012)
        fore=(s*.304,.914,.074)
        limb('Clavicle'+a,cl,shoulder,'Chest')
        limb('UpperArm'+a,shoulder,elbow,'Clavicle'+a)
        limb('Forearm'+a,elbow,fore,'UpperArm'+a)
        link('Hand'+a,right(wrist,s),handpoint(s,28,0,0),'Forearm'+a)
        limb('Cuff'+a,fore,(s*.304,.658,.074),'Forearm'+a)
        link('Grip'+a,contact(s),contact(s)+Z*8.,'Hand'+a,False)
        for i,n in enumerate(['Thumb','Index','Middle','Ring','Little'],-1):
            link(n+a,digit(s,i,.0),digit(s,i,.52),'Hand'+a)
            link(n+'Tip'+a,digit(s,i,.52),digit(s,i,1.),n+a)
        limb('Thigh'+a,(s*.072,.977,0),(s*.059,.522,.024),'Hips')
        limb('Shin'+a,(s*.059,.522,.024),(s*.049,.081,-.023),'Thigh'+a)
        limb('Foot'+a,(s*.049,.081,-.023),(s*.051,.029,.109),'Shin'+a)
        limb('Toe'+a,(s*.051,.029,.109),(s*.055,.029,.176),'Foot'+a)
        limb('Hem'+a,(s*.09,.54,0),(s*.09,.081,0),'Skirt')
        # Small separate pendants are anchored just under the pierced lobes.
        link('Earring'+a,V((s*34.75,-5.71,134.1)),V((s*34.75,-5.71,146.45)),'Head')
    bpy.ops.object.mode_set(mode='OBJECT')
    for n in ('Motion','Sleeves and drape','Gestures','Jewelry'):
        data.collections.new(n)
    for b in data.bones:
        if b.name.startswith(('Cuff','Skirt','Hem')):group='Sleeves and drape'
        elif b.name.startswith('Earring'):group='Jewelry'
        elif b.name.startswith(('Thumb','Index','Little','Ring','Middle','Grip')):group='Gestures'
        else:group='Motion'
        data.collections[group].assign(b)
    rig.select_set(False)
    return rig
