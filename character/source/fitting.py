"""A few rig fitting poses in metres. They are never written into delivery data."""
from geometry import *
from mathutils import Quaternion
C=Quaternion(X,pi*.5)

def angles(x=0.,y=0.,z=0.):return Quaternion(Y,y)@Quaternion(X,x)@Quaternion(Z,z)
class Pose:
    def __init__(self):
        self.rig=bpy.data.objects['Consort']
        self.rest={b.name:C.inverted()@b.head_local for b in self.rig.data.bones}
        self.delta={b.name:Quaternion() for b in self.rig.data.bones}
        self.offset=V((0,0,0))
    def at(self,n):
        parent=self.rig.data.bones[n].parent
        if n=='Hips':return self.rest[n]+self.offset
        if not parent:return self.rest[n]
        return self.at(parent.name)+self.delta[parent.name]@(self.rest[n]-self.rest[parent.name])
    def orient(self,name,q):
        self.delta[name]=q.copy()
    def solve(self,a,b,c,end,pole):
        start=self.at(a)
        one=self.rest[b]-self.rest[a];two=self.rest[c]-self.rest[b]
        r,s=one.length,two.length
        d=clamp((end-start).length,abs(r-s)+.00001,r+s-.00003)
        axis=unit(end-start)
        ahead=(r*r+d*d-s*s)/(2*d)
        cross=unit(pole-axis*pole.dot(axis))
        first=axis*ahead+cross*sqrt(max(0.,r*r-ahead*ahead))
        second=axis*d-first
        self.orient(a,unit(one).rotation_difference(unit(first)))
        self.orient(b,unit(two).rotation_difference(unit(second)))
    def update(self):
        for pb in self.rig.pose.bones:
            b=pb.bone
            q=C@self.delta[b.name]@C.inverted()
            if b.parent:
                p=C@self.delta[b.parent.name]@C.inverted()
                q=p.inverted()@q
            base=b.matrix_local.to_quaternion()
            pb.rotation_mode='QUATERNION'
            pb.rotation_quaternion=base.inverted()@q@base
            if b.name=='Hips':pb.location=base.inverted()@C@self.offset
        bpy.context.view_layer.update()
    def fit(self,style,strength=1.,yaw=1.09):
        bow=strength if style=='bow' else 0.
        fold=strength if style in ('greet','bow') else 0.
        walk=strength if style=='step' else 0.
        reach=strength if style=='offer' else 0.
        overhead=strength if style=='high' else 0.
        turn=strength if style=='listen' else 0.
        squat=strength if style=='squat' else 0.
        self.offset=V((0,-.023*walk-.018*bow-.005*reach-.082*squat,-.044*bow))
        self.orient('Hips',angles(.054*bow))
        self.orient('Spine',angles(.218*bow+.04*reach,-.055*turn))
        chest=angles(.385*bow+.016*walk+.079*reach,-.13*turn+.105*reach)
        self.orient('Chest',chest)
        self.orient('Neck',angles(.49*bow+.096*reach,-.28*turn))
        self.orient('Head',angles(.645*bow-.038*turn+.28*reach,-.603*turn-.125*reach,.052*turn))
        self.orient('Skirt',angles(-.016*walk+.017*bow))
        for s in [1,-1]:
            a=side(s)
            foot='Foot'+a
            advance=.209*s*walk
            ankle=self.rest[foot]+V((s*walk*.014,0,advance))
            self.solve('Thigh'+a,'Shin'+a,foot,ankle,V((s*.044,0,1)))
            self.orient('Hem'+a,angles(-.78*advance+.018*bow))
            self.orient('Clavicle'+a,chest)
            shoulder=self.at('UpperArm'+a)
            wrist=shoulder+chest@V((s*.162,-.444,.095-.102*walk*s))
            folded=chest@(V((s*.108,1.13+.019*s,.244))-self.rest['Chest'])+self.at('Chest')
            wrist=mix(wrist,folded,fold)
            axis=self.rest['Grip'+a]-self.rest['Hand'+a]
            aim=mix(unit(axis),V((-s*.90,-.32,.36)),fold)
            if s<0:
                aim=mix(aim,V((-.051,-.636,.77)),reach)
                aim=mix(aim,V((-.18,.98,.07)),overhead)
            hand=unit(axis).rotation_difference(unit(aim))
            if s<0:
                wrist=mix(wrist,V((-.224,1.04,.384))-hand@axis,reach)
                wrist=mix(wrist,V((-.246,1.816,.192)),overhead)
            pole=V((s*.69,-.89,-.51))
            bend=max(fold,reach,overhead)
            self.solve('UpperArm'+a,'Forearm'+a,'Hand'+a,wrist,mix(V((s*.59,-.22,-1)),pole,bend))
            self.orient('Hand'+a,hand)
            for n in ('Thumb','Index','Middle','Ring','Little'):
                self.orient(n+a,hand)
                self.orient(n+'Tip'+a,hand)
            self.orient('Cuff'+a,angles(.115*s*walk-.064*bend,-yaw*s*fold,.045*s*fold))
            self.orient('Earring'+a,angles(.09*bow,-.52*turn))
        self.update()
