"""Shared modelling tools. Build in the anatomical frame, in millimetres."""
from mathutils import Vector
from math import cos, sin, tau
import bpy
import bmesh
from geometry import linear, smooth, wmix

origin = {}
parent = {}
links = {}
helpers = set()


def index(link, root=None):
    name = link['name']
    links[name] = link
    parent[name] = root
    origin[name] = origin.get(root, Vector()) + Vector(link['at'])
    for child in link.get('children', ()):
        index(child, name)


def world(point):
    x, y, z = point
    return Vector((x, -z, y)) * .001


def frame(name, prefix='Half'):
    helpers.add((prefix, name))
    return prefix + '_' + name


def bend(start, end, distance, radius):
    """Cross a joint through a bisecting frame to keep the outside rounded."""
    if distance <= -radius:
        return start
    if distance >= radius:
        return end
    t = distance / radius
    mid = frame(end)
    return wmix(start if t < 0 else end, mid, .85 * (1 - smooth(0, 1, abs(t))))


def rings(mesh, rows, steps, shape, cap=True):
    result = []
    for row in rows:
        ring = [mesh.add(*shape(row, tau * i / steps)) for i in range(steps)]
        if result:
            mesh.join(result[-1], ring)
        result.append(ring)
    if cap:
        mesh.faces.extend([result[0], result[-1][::-1]])
    return result


def armature():
    data = bpy.data.armatures.new('Practice')
    arm = bpy.data.objects.new('Practice', data)
    bpy.context.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    data.display_type = 'STICK'
    bpy.ops.object.mode_set(mode='EDIT')

    def bone(name, link):
        b = data.edit_bones.new(name)
        b.head = world(origin[link])
        children = [child['name'] for child in links[link].get('children', ())]
        # Prefer the central chain at a branch.
        target = next((k for k in children if k.startswith(('Spine', 'Neck', 'Middle_', 'Second_'))),
                      children[0] if children else None)
        if target:
            direction = origin[target] - origin[link]
        elif links[link]['shapes'] and 'to' in links[link]['shapes'][0]:
            direction = Vector(links[link]['shapes'][0]['to'])
        else:
            direction = Vector((0, 0, 12))
        b.tail = b.head + world(direction)
        if parent[link]:
            b.parent = data.edit_bones[parent[link]]
        if name != link:
            b.hide = True
    for name in links:
        bone(name, name)
    for prefix, link in sorted(helpers):
        bone(prefix + '_' + link, link)
    bpy.ops.object.mode_set(mode='OBJECT')
    arm.select_set(False)
    return arm


class Surface:
    def __init__(self, name, material, polish=False, metallic=0, subdivision=0):
        self.name = name
        self.material = material
        self.roughness = .34 if polish else .67
        self.metallic = metallic
        self.subdivision = subdivision
        self.points = []
        self.tint = []
        self.faces = []
        self.weights = []

    def add(self, position, color, groups):
        self.points.append(world(position))
        self.tint.append((*linear(color), 1))
        if isinstance(groups, str):
            groups = {groups: 1}
        total = sum(groups.values())
        self.weights.append({name: w / total for name, w in groups.items() if w > .00001})
        return len(self.points) - 1

    def join(self, a, b, loop=True):
        assert len(a) == len(b)
        for i in range(0 if loop else 1, len(a)):
            self.faces.append([a[i-1], a[i], b[i], b[i-1]])

    def write(self, arm):
        if not self.points:
            return
        mesh = bpy.data.meshes.new(self.name)
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        mesh.from_pydata(self.points, [], self.faces)
        mat = bpy.data.materials.get(self.material)
        if not mat:
            mat = bpy.data.materials.new(self.material)
            mat.use_nodes = True
            tree = mat.node_tree
            shader = tree.nodes.get('Principled BSDF')
            tint = tree.nodes.new('ShaderNodeVertexColor')
            tint.layer_name = 'Paint'
            tint.location = (-300, 240)
            tree.links.new(tint.outputs['Color'], shader.inputs['Base Color'])
            shader.inputs['Roughness'].default_value = self.roughness
            shader.inputs['Metallic'].default_value = self.metallic
        mesh.materials.append(mat)
        color = mesh.color_attributes.new(name='Paint', type='FLOAT_COLOR', domain='POINT')
        color.data.foreach_set('color', [v for row in self.tint for v in row])
        for i, row in enumerate(self.weights):
            for name, weight in row.items():
                assert name in arm.data.bones, name
                group = obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)
                group.add([i], weight, 'REPLACE')
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        if self.name in ('Palms','Tabi','Trousers'):
            assert not any(not e.is_manifold for e in bm.edges), 'Open edge on ' + self.name
            assert not any(not v.is_manifold for v in bm.verts), 'Split web on ' + self.name
        if self.name in ('Trousers','Jacket','Tabi'):
            # Fair the transitions across the deltoids, iliac crest and instep.
            if self.name == 'Jacket':
                region = [v for v in bm.verts if abs(v.co.x)>.098 and v.co.z>1.267]
            elif self.name == 'Trousers':
                region = [v for v in bm.verts if .754<v.co.z<.98]
            else:
                region = [v for v in bm.verts if .019<v.co.z<.113]
            for _ in range(4):
                bmesh.ops.smooth_vert(bm, verts=region, factor=.51,
                                      use_axis_x=True,use_axis_y=True,use_axis_z=True)
        bm.to_mesh(mesh)
        bm.free()
        for face in mesh.polygons:
            face.use_smooth = True
        obj.parent = arm
        if self.subdivision:
            mod = obj.modifiers.new('Skin polish', 'SUBSURF')
            mod.levels = mod.render_levels = self.subdivision
        skin = obj.modifiers.new('Body frames', 'ARMATURE')
        skin.object = arm
        mesh.update()
