"""Short training jacket, tapered trousers and five separately moving toe pockets."""
from math import cos, sin, pi
from mathutils import Vector
from geometry import Curve, blend, dye, g, mix, smooth, spow, weights, wmix
from surface import Surface, bend, frame, origin, parent, rings

jacket = Surface('Jacket', 'Damask')
pants = Surface('Trousers', 'Indigo')
socks = Surface('Tabi', 'Flax')
trim = Surface('Binding', 'Reed')
metal = Surface('Buttons', 'Brass', polish=True, metallic=.46)
cloth, shadow, deep, ink = '4e8a97', '244561', '23364f', '192942'
jade, gold, paper = '8fd1bf', 'f3c788', 'fff0d9'
surfaces = (jacket, pants, socks, trim, metal)


def rows(profile, count=2):
    result = []
    for a,b in zip(profile, profile[1:]):
        result.extend(mix(a[0],b[0],i/count) for i in range(count))
    return result+[profile[-1][0]]


def stud(point, size, bone, color=gold):
    def shape(t, a):
        pos = Vector((size[0]*cos(t)*sin(a),size[1]*sin(t),size[2]*cos(t)*cos(a)))
        return point + pos, color, bone
    rings(metal, [-1.52,-1.1,-.58,0,.58,1.1,1.52], 12, shape)


def vertical(t, joints, lengths, radii):
    for i, (length,radius) in enumerate(zip(lengths,radii)):
        if t < length+radius:
            return bend(joints[i],joints[i+1],t-length,radius)
    return joints[-1]


def torso():
    root = origin['Hips']
    lumbar, thoracic = [origin[n].y-root.y for n in ('Spine','Chest')]
    def wt(t):
        return vertical(t,['Hips','Spine','Chest'],[lumbar,thoracic],[81,79])

    # Height, half breadth, front, back, sagittal shift.
    seams = [(118,131,92,92,-1),(140,119,86,84,0),(147,119,86,84,0),
             (190,115,83,81,1),(232,121,85,85,0),(273,129,90,89,1),
             (305,138,101,92,3),(344,146,113,96,4),(361,148,112,96,4),
             (402,150,98,89,0),(435,163,87,84,-4),(462,175,79,75,-5),
             (477,163,68,66,-4),(490,134,57,54,-3),(504,82,49,44,0),(508,48,44,41,1)]
    section = Curve(seams)
    def fabric(t, a, extra=0):
        w,h,b,dz = section(t)
        side, front = sin(a),cos(a)
        height = t-9*side**2*smooth(421,491,t)
        pleat = 1.15*sin(12*a + t*.016) + .62*sin(23*a - t*.013)
        extra += pleat * (1-smooth(273,450,t))
        p = Vector(((w+extra)*side, height, dz+((h if front>0 else b)+extra)*front))
        light = .84 + .16*max(front,0) + .021*pleat
        tone = blend(cloth,shadow,.18+.38*abs(side)**5+.22*g(t-150,56))
        bone = wt(t)
        # Let the clavicle lift the shoulder of the jacket too.
        amount = smooth(362,479,t)*smooth(45,148,abs(p.x))
        if amount:
            bone=wmix(bone,'Collar'+('_L' if p.x>0 else '_R'),amount*.82)
        return root+p,dye(tone,light),bone

    levels = [t for t in section.sample(3) if t<371] + [371,389,410,433,457,479,490,497,502,505,508]
    lower, upper = levels.index(371),levels.index(490)
    rings_by_t={}
    for i,t in enumerate(levels):
        for j in range(48):
            if lower<i<upper and abs(j%24-12)<4:
                continue
            rings_by_t[i,j]=jacket.add(*fabric(t,pi*j/24))
    for i in range(len(levels)-1):
        for j in range(48):
            if lower<=i<upper and 8<=j%24<16:
                continue
            k = (j+1)%48
            jacket.faces.append([rings_by_t[i,j],rings_by_t[i,k],
                                 rings_by_t[i+1,k],rings_by_t[i+1,j]])
    jacket.faces.extend([[rings_by_t[i,j] for j in range(48)] for i in (0,len(levels)-1)])
    for s in (1,-1):
        def rim(i,j):
            return rings_by_t[i, (s*(12+j))%48]
        boundary=([rim(t,-4) for t in range(lower,upper)]+[rim(upper,j) for j in range(-4,4)]+
                  [rim(t,4) for t in range(upper,lower,-1)]+[rim(lower,j) for j in range(4,-4,-1)])
        sleeve(s,boundary[3:]+boundary[:3])

    def stripe(steps,color,shift=1):
        def course(t,a):
            point,_,bone = fabric(t,a,shift)
            return point,color,bone
        rings(trim,steps,48,course,False)
    stripe([120,126,146,169,180,187],ink,3)
    stripe([130,133,154,170,175],shadow,4)
    stripe([121,124],gold,5)
    stripe([181,184],gold,5)
    stripe([142,156,166],cloth,5)
    stripe([149,152],jade,6)
    stud(root+Vector((0,154,91)),(21,22,6),wt(154))
    stud(root+Vector((0,154,97)),(16,16,4),wt(154),'71b2a5')
    stud(root+Vector((0,154,101)),(6,6,2),wt(154),paper)

    def collar(row,a):
        t,r,front,color=row
        pos = Vector((r*sin(a),t-7*cos(a),4+front*cos(a)))
        return root+pos,color,wmix('Chest','Neck',.24*smooth(480,527,t))
    # Start the collar facing inside the jacket so the folded edge does
    # not emerge through the chest when the neck turns.
    rings(jacket,[(465,60,50,cloth),(480,63,57,cloth),(490,61,59,cloth),(506,51,54,cloth),
                  (522,46,51,shadow),(524,45,50,paper),(530,43,48,paper),
                  (530,40,44,'ded7c2'),(501,42,48,'d5c2aa')],36,collar,False)
    for side in (1,-1):
        if side>0:
            path = [(399,.016),(414,.09),(444,.228),(473,.323),(492,.393),(501,.47)]
        else:
            path = [(177,-.95),(243,-.76),(323,-.48),(392,-.06),(444,.196),(476,.328),(500,.454)]
        guide = Curve(path)
        previous = None
        for t in guide.sample(10):
            mid = guide(t)[0]
            line = []
            for offset,color in [(-16,ink),(-14,'dbbea0'),(-12,paper),(-5,paper),
                                 (0,'accaaf'),(2,shadow),(11,shadow),(12,gold),(14,cloth),(16,cloth)]:
                a = side*(mid+offset/section(t)[0])
                p,_,bone=fabric(t,a,2.2 if side==1 else 3.6)
                line.append(trim.add(p,color,bone))
            if previous:trim.join(previous,line,False)
            previous=line


def sleeve(s,opening):
    side = '_L' if s == 1 else '_R'
    upper, fore = 'UpperArm'+side, 'Forearm'+side
    pivot = origin[upper]
    elbow = pivot.y-origin[fore].y
    cuff = pivot.y-origin['Hand'+side].y-96
    # The humeroulnar crease does not spin with the radial end of the wrist.
    unrolled = frame(fore,'Elbow')
    def wt(t):
        if t < 54:
            return bend(parent[upper],upper,t+3,54)
        if t < elbow-52:
            return upper
        if t <= elbow+50:
            u=(t-elbow)/51
            return wmix(upper if u<0 else unrolled,frame(fore),.82*(1-smooth(0,1,abs(u))))
        return weights(unrolled,fore,smooth(elbow+50,cuff,t))
    seams = [(-51,12,13,-9,1),(-46,26,27,-7,1),(-31,43,42,-4,1),
             (-10,53,51,-3,0),(16,55,53,-2,0),(55,51,51,-2,1),
             (92,47,47,-1,2),(151,44,47,-1,3),(184,43,45,0,2),
             (211,40,42,0,1),(246,36,38,0,0),(271,35,37,0,-2),
             (290,36,37,0,-4),(308,35,36,0,-3),(341,36,39,0,-2),
             (375,35,38,0,-1),(408,32,34,0,0),(cuff,29,31,0,0)]
    profile = Curve(seams)
    def fabric(t,a,offset=0):
        w,h,dx,dz = profile(t)
        folds = g(t-elbow,55)*sin(t*.25+2.3*sin(a))+g(t-88,66)*sin(a*6+t*.07)
        offset += .97*folds + .38*cos(9*a+t*.06)
        p = Vector((s*(dx+(w+offset)*sin(a)),-t,dz+(h+offset)*cos(a)))
        color = blend(cloth,shadow,.13+.3*max(0,-sin(a))+.28*smooth(260,421,t))
        return pivot+p,dye(color,1+.04*folds),wt(t)
    last=opening
    for offset,(dx,width,t,rise,depth) in enumerate([
        (-19,13,29,56,62),(-10,30,34,53,60),(-4,41,45,43,56),(-2,49,61,30,53),
        (-2,50,78,17,51),(-1,48,94,5,48)]):
        row=[]
        for k in range(28):
            a=pi*k/14
            rel=Vector((s*(dx+width*sin(a)), -t+rise*sin(a),depth*cos(a)))
            rim=wmix('Chest','Collar'+side,.56+.3*sin(a))
            edge=wmix(parent[upper],frame(upper),.45)
            bone=wmix(rim,edge,smooth(-1,1.75,offset))
            bone=wmix(bone,upper,smooth(.55,5,offset))
            row.append(jacket.add(pivot+rel,blend(cloth,shadow,.18+.18*max(0,-sin(a))),bone))
        jacket.join(last,row)
        last=row
    branch=rings(jacket,[t for t in rows(seams,3) if t>101],28,fabric,False)
    jacket.join(last,branch[0])
    jacket.faces.append(branch[-1])
    def hem(courses):
        def section(row,a):
            t,k,c=row
            p,_,weight=fabric(t,a,k)
            return p,c,weight
        rings(trim,courses,28,section,False)
    hem([(118,.7,shadow),(120,1.3,shadow),(123,1.6,jade),(127,1.3,jade),
         (131,1.3,cloth),(133,1.3,shadow)])
    hem([(cuff+t,k,c) for t,k,c in
         [(-53,.8,shadow),(-51,1.6,ink),(-48,1.7,gold),(-46,1.7,ink),
          (-42,2,deep),(-30,2,shadow),(-22,2,shadow),(-20,2,jade),
          (-17,2,jade),(-14,2,shadow),(-10,2,gold),(-8,2,ink),
          (-5,1.8,ink),(-4,1.8,paper),(1,1.7,paper),(2,-3,'d8d2c6')]])
    for a in (1.15,1.58,1.99):
        p,_,bone = fabric(cuff-32,a,2.1)
        stud(p,(1.9,3.6,3.2),bone)


def trousers():
    # One continuous fork. The centre front and back meet at the inseam.
    centre=origin['Hips']
    sections=[(-147,111,80,71,0),(-125,121,87,79,0),(-102,138,91,94,0),
              (-68,155,97,104,0),(-35,164,101,112,0),(0,168,102,113,.09),
              (24,168,101,111,.21),(43,167,99,107,.47),(58,166,98,103,.75),
              (73,164,97,99,1)]
    last=None
    vertices={}
    for t,w,front,back,f in sections:
        for face in (1,-1):
            for k in range(-14,15):
                if face==-1 and (abs(k)==14 or (k==0 and f==1)):
                    vertices[k,face]=vertices[k,1]
                    continue
                theta=abs(k)*pi/28
                x=w*mix(sin(theta),sin(theta)**2,f)
                z=face*(front if face==1 else back)*mix(cos(theta),sin(2*theta),f)
                z-=6
                s=1 if k>0 else -1
                thigh='Thigh'+('_L' if s>0 else '_R')
                weight=smooth(-26,105,t)*smooth(0,33,x)
                # Keep the tucked waistband on the same lumbar blend as
                # the sash. The cloth below it stays with the pelvis.
                if t < -30:
                    bone=bend('Hips','Spine',-t-(origin['Spine'].y-centre.y),81)
                else:
                    bone=wmix('Hips',bend('Hips',thigh,t,86),weight)
                h=t+f*(12*g(x,19)-4*g(x-115,55))
                pos=centre+Vector((s*x,-h,z))
                color=blend(ink,shadow,.22+.47*(x/w)**3)
                vertices[k,face]=pants.add(pos,color,bone)
        row=([vertices[j,1] for j in range(-14,14)]+[vertices[j,-1] for j in range(14,-14,-1)])
        if last:pants.join(last,row)
        else:pants.faces.append(row)
        last=row
    for s in (1,-1):
        rim=([vertices[s*j,1] for j in range(14)]+[vertices[s*j,-1] for j in range(14,0,-1)])
        leg(s,rim[7:]+rim[:7])


def leg(s,opening):
    side = '_L' if s == 1 else '_R'
    thigh, shin, foot = 'Thigh'+side, 'Shin'+side, 'Foot'+side
    pivot = origin[thigh]
    knee = pivot.y-origin[shin].y
    ankle = pivot.y-origin[foot].y
    def weight(t):
        return vertical(t,['Hips',thigh,shin,foot],[0,knee,ankle],[86,61,43])
    seams = [(-70,53,65,-14,-12),(-54,73,91,-13,-10),(-22,85,101,-9,-7),
             (23,86,100,-9,-6),(62,82,98,-9,-7),(97,79,93,-7,-4),
             (161,72,82,-6,5),(208,68,77,-6,7),(284,62,67,-4,3),
             (340,53,56,-4,0),(376,48,51,-3,1),(400,49,51,-1,6),
             (420,49,49,0,6),(445,46,48,0,2),(468,44,47,0,0),
             (520,48,51,2,-7),(569,49,54,3,-13),(619,45,49,2,-12),
             (666,39,41,1,-9),(704,33,36,0,-6),(752,29,32,0,-6),
             (764,28,30,0,-4),(778,24,24,0,-4)]
    section=Curve(seams)
    def fabric(t,a,extra=0):
        w,h,dx,dz = section(t)
        ripple = g(t-knee,49)*sin(t*.22+cos(a)*2)+g(t-707,44)*sin(t*.21+sin(a))
        offset = extra + ripple*1.6+.54*sin(a*12+t*.054)
        p=Vector((s*(dx+(w+offset)*sin(a)),-t,dz+(h+offset)*cos(a)))
        tone=blend(ink,shadow,.21+.48*abs(sin(a))+.15*g(t-knee,37))
        return pivot+p,dye(tone,.96+.063*ripple),weight(t)
    main=rings(pants,[t for t in rows(seams,2) if t>=96],28,fabric,False)
    pants.join(opening,main[0])
    pants.faces.append(main[-1])
    def stripe(t,a):
        p,_,wt=fabric(t,a,1.9)
        return p,(shadow if t<753 else deep),wt
    rings(trim,[721,725,733,742,752,756,759],28,stripe,False)
    for t,color in [(726,cloth),(750,jade)]:
        def hem(row,a):
            p,_,wt=fabric(row,a,2.4)
            return p,color,wt
        rings(trim,[t,t+3],28,hem,False)
    last=None
    for t in rows(seams,2):
        if t<97 or t>720:continue
        row=[]
        for k,c in [(-.115,ink),(-.084,shadow),(-.034,cloth),(0,cloth),(.035,shadow),(.115,ink)]:
            p,_,wt=fabric(t,pi/2+k,1.1)
            row.append(trim.add(p,c,wt))
        if last:trim.join(last,row,False)
        last=row



def foot(data,s):
    side = '_L' if s==1 else '_R'
    name = 'Foot'+side
    pivot = origin[name]
    # Each course passes from the front of the ankle round the heel.
    # At the instep the same sections turn from vertical to horizontal.
    # Front Z and height, back Z and height, breadth and lateral shift.
    profiles = [(25,75,-35,75,26,-1),(29,63,-38,63,30,0),
                (28,51,-39,51,29,0),(27,33,-39,33,28,0),
                (29,16,-38,16,28,0),(32,6,-41,0,31,0),
                (37,-1,-52,-18,33,0),(45,-7,-61,-31,34,0),
                (53,-13,-65,-44,35,0),(59,-18,-62,-57,35,1),
                (66,-22,-54,-69,36,1),(71,-25,-38,-75,36,1),
                (76,-28,-16,-75,37,2),(81,-30,9,-74,38,3),
                (86,-32,35,-72,40,4),(92,-34,61,-73,44,4),
                (98,-36,82,-75,48,3),(102,-40,96,-75,49,2),
                (107,-46,106,-74,49,2),(114,-51,114,-74,49,2)]
    count=30
    last=len(profiles)-1
    vertices={}
    rays=data['toes']
    edges=[-46.5]+[(a['x']+b['x'])*.5 for a,b in zip(rays,rays[1:])]+[49.5]
    def tint(level,top):
        return blend('b9d3d2',deep,smooth(-67,-74,level)) if not top else 'd3e4dc'
    for row,(front,h,back,b,w,shift) in enumerate(profiles):
        for face in (1,-1):
            for j in range(count+1):
                if face==-1 and (j in (0,count) or (row==last and j%6==0)):
                    vertices[row,j,face]=vertices[row,j,1]
                    continue
                lateral=j/15-1
                y=(h+b)/2
                z=(front+back)/2
                q=face*(max(0,1-abs(lateral)**mix(2,2.8,smooth(9,17,row))))**.48
                x=w*lateral+shift
                y+=q*(h-b)/2
                z+=q*(front-back)/2
                y+=smooth(10,14,row)*g(z-34,37)*max(0,-lateral)*10
                bone=bend('Shin'+side,name,-y,44) if row<11 else name
                if row>=16:
                    i=min(4,j//6)
                    f=rays[i]
                    a=(j-i*6)*pi/6
                    base=f['name']+side
                    k=smooth(15,19,row)
                    x=mix(x,mix(edges[i],edges[i+1],.5-.5*cos(a)),k)
                    target=origin[base]-pivot
                    y=mix(y,target.y+face*(f['r']+.2)*sin(a),k*k)
                    z=mix(z,target.z+8.8+sin(a)*1.4,k)
                    if j%6==0 and j and j<count:
                        seam=origin[rays[j//6-1]['name']+side]-pivot
                        z=mix(z,(seam.z+target.z)/2+7.2,k)
                        y=mix(y,(seam.y+target.y)/2,k*k)
                        fwd=weights(base,rays[j//6-1]['name']+side,.5)
                        bone=wmix(name,fwd,.51*k)
                    else:
                        bone=bend(name,base,z-target.z,10)
                color=tint(y,face>0)
                p=pivot+Vector((s*x,y,z))
                vertices[row,j,face]=socks.add(p,color,bone)
    for row in range(last):
        for face in (1,-1):
            for j in range(count):
                socks.faces.append([vertices[row,j,face],vertices[row,j+1,face],
                                    vertices[row+1,j+1,face],vertices[row+1,j,face]])
    def course(row,start,end):
        return ([vertices[row,j,1] for j in range(start,end)]+
                [vertices[row,j,-1] for j in range(end,start,-1)])
    socks.faces.append(course(0,0,count))
    for i,toe in enumerate(rays):
        key=toe['name']+side
        base=origin[key]
        lengths=toe['lengths']
        r=toe['r']
        total=sum(lengths)
        tip=toe['name']+'Tip'+side
        joints=[key]+([toe['name']+'Mid'+side] if len(lengths)>2 else [])+[tip]
        stops=[lengths[0]]+([total-lengths[2]] if len(lengths)>2 else [])
        samples=[(12,.98)]
        for t in stops:
            samples.extend([(t-3,.94),(t,.97),(t+3,.93)])
        samples.extend([(total-.85*r,.91),(total-.58*r,.82),(total-.31*r,.67),
                        (total-.1*r,.4),(total-.01*r,.13)])
        def pad(row,a):
            t,k=row
            x=-s*r*k*cos(a)
            y=r*k*sin(a)-.14*r*smooth(2,total-4,t)
            point=base+Vector((x,y,t))
            tone=tint(point.y-pivot.y,y>0)
            return point,tone,vertical(t,joints,stops,[4.5]*len(stops))
        body=rings(socks,samples,12,pad,False)
        socks.join(course(last,6*i,6*i+6),body[0])
        socks.faces.append(body[-1])


def build(data):
    torso()
    trousers()
    for s in (1,-1):
        foot(data,s)
