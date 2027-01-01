"""A single closed surface per hand from mid forearm through all five digits."""
from math import sin, cos, pi, tau
from mathutils import Vector
from geometry import g, blend, dye, smooth, wmix, mix
from surface import Surface, bend, origin, parent, frame

skin = Surface('Palms', 'Skin', subdivision=1)
nails = Surface('NailBeds', 'Pearl', polish=True)


def complexion(warmth, light=1):
    return dye(blend('ffdbc5', 'de8c76', warmth), light)


def bridge(previous, current):
    """Find the thumb ring seam closest to the radial opening."""
    size = len(current)
    assert len(previous) == size
    def cost(ids):
        return sum((skin.points[i] - skin.points[j]).length_squared for i, j in zip(ids, current))
    return min(([previous[(i + k * sign) % size] for k in range(size)]
                for i in range(size) for sign in (-1, 1)), key=cost)


def digit(name, start_ring, direction, volar, axis, lengths, radius, side, thumb=False):
    base = origin[name + side]
    a, b, c = lengths
    total = a + b + c
    first, middle, tip = [name + ext + side for ext in ('', 'Mid', 'Tip')]
    if thumb:
        first, middle = 'ThumbRay' + side, 'Thumb' + side
        base = origin[first]
    # Tiny variations in width and flesh across the joints keep the finger
    # bones and pads legible at high magnification.
    steps = len(start_ring)
    levels = [(a - 8, .955), (a - 4, 1.01), (a - 1, 1.035), (a + 1, 1.02),
              (a + 4, .92), (a + b * .45, .839), (a + b - 4, .835),
              (a + b - 1, .897), (a + b + 1, .88), (a + b + 4, .80)]
    roundness = radius * .80
    levels += [(total - roundness * x, ratio * .8) for x, ratio in
               [(1.47, .98), (1.12, 1.01), (.84, .99), (.53, .89),
                (.29, .713), (.11, .46), (.02, .205)]]
    if thumb:
        levels = [(28, 1.09)] + levels
    else:
        levels = [(a * .42, .985), (a * .59, .95)] + levels
    assert all(levels[i][0] < levels[i+1][0] for i in range(len(levels)-1))
    last = start_ring
    for t, width in levels:
        row = []
        bone = bend(first, middle, t - a, 7) if t < a + b / 2 else bend(middle, tip, t - a - b, 6)
        for k in range(steps):
            v = tau * k / steps
            inside = sin(v)
            pad = max(0, inside)
            back = max(0, -inside)
            nail = smooth(total - 1.95 * roundness, total - roundness, t)
            joint = g(t-a, 3.2) + .8*g(t-a-b, 2.8)
            crease = (g(t-a-1, 1.25) + g(t-a-b-1, 1.15)) * pad
            distal = g(t-total+roundness, roundness)
            h = width * radius * (1 + .06*pad - .105*back*nail - .1*crease + .089*joint*back)
            pos = (base + direction * t + volar * (h * inside + .28 * distal) -
                   axis * (cos(v) * width * radius * .975))
            color = complexion(.13 + .165*joint + .18*distal + .147*back*joint + .28*crease,
                               1 - .105 * crease)
            row.append(skin.add(pos, color, bone))
        if thumb and last is start_ring:
            last = bridge(last, row)
            # The web moves partly with the first metacarpal. Add a support
            # course at its base so opposition does not fold a single long quad.
            support = []
            for i,j in zip(last,row):
                p = skin.points[i].lerp(skin.points[j], .53)
                point = Vector((p.x, p.z, -p.y)) * 1000
                support.append(skin.add(point, complexion(.215), wmix(skin.weights[i], first, .58)))
            skin.join(last, support)
            last = support
        skin.join(last, row)
        last = row
    skin.faces.append(last)

    # Inset oval nail with a pale curved free edge. The far edge rolls
    # down over the fingertip instead of protruding from the contact pad.
    last = None
    for f, w, height, col in [(-1.89,.25,.855,'e09387'),(-1.74,.53,.90,'f1aca0'),
                              (-1.49,.619,.935,'fad1c6'),(-1.08,.647,.932,'f9c4bc'),
                              (-.75,.641,.89,'f8c4b9'),(-.61,.622,.837,'ffdfd4'),
                              (-.46,.5,.746,'ffe7db'),(-.4,.24,.695,'fbdcd0')]:
        row = []
        for k in range(-4, 5):
            u = k / 4
            p = base + direction * (total + roundness * (f + (.15 if f < -1.3 else -.125) * u*u))
            p += roundness * (axis * (w * u) - volar * (height - .24*u*u))
            row.append(nails.add(p, dye(col, 1 - .045 * u*u), bend(middle, tip, c+roundness*f, 6)))
        if last:
            nails.join(last, row, loop=False)
        last = row


def build(data, s):
    side = '_L' if s == 1 else '_R'
    name = 'Hand' + side
    forearm = 'Forearm' + side
    wrist = origin[name]
    fingers = list(reversed(data['rays']))
    # Distance down the hand, half width, dorsal radius, palmar radius, offset.
    # The last two courses track each MCP. Each internal web is one shared
    # vertex at the crotch of two otherwise separate loops.
    profile = [(-132,31,26,26,0),(-99,28,23,24,0),(-64,25,19,19,0),
               (-39,25,17,17,0),(-20,26,16,16,0),(-9,27,16,16,0),
               (0,28,15,15,0),(9,29,14,16,0),(17,31,13,16,0),
               (26,32.5,12.3,16.8,0),(37,34,11.7,17,0),
               (49,35.5,11,16.2,0),(59,36.5,10.7,16,0),
               (67,37,10.7,15.9,0),(73,37,10,15.6,0),(78,37,10,14.8,0),(81,37,10,11,0)]
    count = 24
    last = len(profile) - 1
    root = [f['base'] for f in fingers]
    web = [(-35.2, 5, 88),(-18.5,3,88),(-.75,.5,96),(17.75,1,99),(36,2,103)]
    vertices = {}

    def point(row, col, face):
        t, w, dorsal, palmar, dz = profile[row]
        section = min(col // 6, 3)
        i = (col - 6*section)/6
        a, b = web[section:section+2]
        x, y, z = root[section]
        angle = pi * i
        loc = .5 - .5 * cos(angle)
        width = mix(a[0], b[0], loc)
        knuckle = sin(angle)
        across = col / 12 - 1
        # Move from a wrist ellipse to a flatter, gently cupped palm.
        flat = smooth(-4, 55, t)
        thick = max(0,1 - abs(across)**mix(2,4,flat))**.5
        u = (palmar if face > 0 else -dorsal) * thick + flat * 4.6 * across**2
        v = w * across + dz
        u += .9*g(t+15,9)*g(v+22,7) * face
        u += flat * (g(v-18,12)*g(t-38,24)*4.2 + g(v+22,10)*g(t-52,24)*2.9) * max(0,face)
        u += (1.4*g(t-59,17)*g(v+26,10) - 2.1*g(t-67,12)*g(v+10,9))*max(0,face)
        u -= 1.87*g(t-55,25)*knuckle**3 * max(0,-face)
        v = mix(v, width, smooth(51, 83, t))
        color = .072 + .18*g(t+9,5.5) + .18*g(t-46,22)*max(0,face)
        color += .175*g(t-40,22)*g(abs(v)-21,9)*max(0,face)
        color += .131*g(t-58,27)*(1-knuckle)*max(0,-face)
        if row >= last-3:
            f = (row - last + 3) / 3
            ts = mix(a[2], b[2], loc)
            t = mix(67, ts + knuckle * (10 - .06 * ts), f)
            middle = mix(a[1], b[1], loc)
            u = mix(u, mix(middle, -x, knuckle) + face * knuckle * fingers[section]['r'], f**1.7)
            u -= 1.3*knuckle*g(t+y,5)*max(0,-face)
            color += .28*g(t+y,5) + .16*f*(1-knuckle)
        bone = bend(forearm, name, t, 21)
        if t > 19:
            weights_for_rays = []
            for index,f in enumerate(fingers):
                xx, yy, zz = f['base']
                key = f['name'] + side
                attachment = parent[key]
                ray = wmix(name, attachment, smooth(21,55,t)) if attachment != name else name
                wt = wmix(ray,key,smooth(-15,15,t+yy))
                # A single bisector supports the central knuckle. At a web
                # both fingers need direct influence within four GLB slots.
                peak = (1-smooth(2,6,abs(v-zz))) * (1-smooth(1,15,abs(t+yy)))
                wt = wmix(wt,frame(key),.86*peak)
                # Only the neighbouring rays share a web. Keep skin farther
                # from a knuckle independent of that finger's rotation.
                amount = 1
                if index:
                    amount *= smooth(fingers[index-1]['base'][2],zz,v)
                if index+1<len(fingers):
                    amount *= 1-smooth(zz,fingers[index+1]['base'][2],v)
                if amount:
                    weights_for_rays.append((amount,wt))
            total = sum(k for k, _ in weights_for_rays)
            bone = {}
            for alpha, groups in weights_for_rays:
                for n, value in ({groups:1} if isinstance(groups,str) else groups).items():
                    bone[n] = bone.get(n,0) + value * alpha / total
            thenar = smooth(7,30,v) * g(t-41,20) * (1-smooth(55,71,t)) * (.56 if face>0 else .17)
            bone = wmix(bone,'ThumbRay'+side,thenar)
        return wrist+Vector((-s*u,-t,v)),complexion(color),bone

    # Cut one radial opening, including both the palmar and dorsal boundary.
    lo, hi = 7, 12
    cut = {1:19,-1:22}
    for row in range(last+1):
        for face in (1, -1):
            for col in range(count+1):
                if lo < row < hi and col > cut[face]:
                    continue
                if face == -1 and (col in (0,count) or (row==last and col%6==0)):
                    vertex = vertices[row,col,1]
                else:
                    vertex = skin.add(*point(row,col,face))
                vertices[row,col,face] = vertex
    for row in range(last):
        for face in (1,-1):
            for col in range(cut[face] if lo<=row<hi else count):
                skin.faces.append([vertices[row,col,face],vertices[row,col+1,face],
                                   vertices[row+1,col+1,face],vertices[row+1,col,face]])
    def across(row, start, end):
        return ([vertices[row,j,1] for j in range(start,end)] +
                [vertices[row,j,-1] for j in range(end,start,-1)])
    skin.faces.append(across(0,0,count))
    for i, f in enumerate(fingers):
        digit(f['name'],across(last,6*i,6*i+6),Vector((0,-1,0)),Vector((-s,0,0)),
              Vector((0,0,1)),f['lengths'],f['r'],side)
    opening = ([vertices[row,19,1] for row in range(lo,hi)] +
               [vertices[hi,j,1] for j in range(19,24)] + [vertices[hi,j,-1] for j in range(24,22,-1)] +
               [vertices[row,22,-1] for row in range(hi,lo,-1)] +
               [vertices[lo,j,-1] for j in range(22,24)] + [vertices[lo,j,1] for j in range(24,19,-1)])
    x,y,z = data['thumbRay']
    direction = Vector((s*x,y,z))
    volar = Vector((0,-z,y)).normalized()
    digit('Thumb',opening,direction,volar,volar.cross(direction).normalized(),
          data['thumbLengths'],10.5,side,True)
