# TARS' eigener Kopf (TARS & Schrubbi, 28.12.2026) – Hintergrund-Bau mit MPFB, Assets CC0
# Aufruf: blender -b --python-exit-code 1 -P bau_tars.py -- <einstellungen.json>
import bpy, sys, os, json, importlib, bmesh, math
from mathutils import Vector
argv = sys.argv[sys.argv.index("--") + 1:]
E = json.load(open(argv[0], encoding="utf-8"))
WURZEL = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NAME = E.get("name", "tars01")
m = importlib.import_module("bl_ext.blender_org.mpfb.services")
HS, FS, TS, XS = m.HumanService, m.FaceService, m.TargetService, m.ExportService
for ob in list(bpy.data.objects): bpy.data.objects.remove(ob, do_unlink=True)

info = HS._create_default_human_info_dict()
info["phenotype"].update({"gender": 1.0, "age": E["alter"], "muscle": E.get("muskel", .5), "weight": E.get("gewicht", .55),
                          "race": {"caucasian": 1.0, "african": 0.0, "asian": 0.0}})
info.update({
    "eyes": "high-poly/high-poly.mhclo", "eyebrows": E.get("brauen", "Mind_Eyebrows_01/mind_eyebrows_01.mhclo"),
    "eyelashes": "eyelashes01/eyelashes01.mhclo", "teeth": "teeth_base/teeth_base.mhclo", "tongue": "tongue01/tongue01.mhclo",
    "hair": E.get("haare", "short02/short02.mhclo"), "clothes": ["male_casualsuit01/male_casualsuit01.mhclo"],
    "skin_mhmat": E.get("haut", "middleage_caucasian_male/middleage_caucasian_male.mhmat"),
    "skin_material_type": "MAKESKIN", "eyes_material_type": "MAKESKIN", "alternative_materials": {},
    "targets": [{"target": k, "value": v} for k, v in E.get("targets", {}).items()],
    "rig": E.get("rig", ""),
})
einst = {"mask_helpers": True, "detailed_helpers": False, "extra_vertex_groups": True, "feet_on_ground": E.get("fuesse_boden", True), "scale": 0.1,
         "subdiv_levels": 0, "load_clothes": True, "material_instances": False, "bodypart_deep_search": True,
         "clothes_deep_search": False, "override_skin_model": "PRESET", "override_clothes_model": "PRESET",
         "override_eyes_model": "PRESET", "override_rig": E.get("override_rig", "PRESET" if E.get("rig") else "NONE")}
basis = HS.deserialize_from_dict(info, einst)
print("MENSCH", basis.name, len(basis.data.vertices), "targets", len(info["targets"]))
TS.bake_targets(basis)
FS.load_targets(basis, load_microsoft_visemes=True, load_meta_visemes=False, load_arkit_faceunits=True)
FS.interpolate_targets(basis)
if basis.parent and basis.parent.type == "ARMATURE":   # Skelett an den fertig geformten Koerper anpassen
    RS = m.RigService
    bpy.context.view_layer.objects.active = basis.parent
    RS.refit_existing_armature(basis.parent, basis)
    hb = basis.parent.data.bones.get("head")
    import numpy as np
    print("RIGMW", [list(map(lambda v: round(v,3), r)) for r in basis.parent.matrix_world], "BASISMW", [list(map(lambda v: round(v,3), r)) for r in basis.matrix_world], "basis maxz", round(max((basis.matrix_world @ v.co).z for v in basis.data.vertices),3), "parent_type", basis.parent_type)
    print("RIG refit, head z", round((basis.parent.matrix_world @ hb.head_local).z, 3) if hb else None)

# Farben: Haare, Pulli
def faerben(ob, rgb, mix=1.0, art="MULTIPLY"):
    for slot in ob.material_slots:
        mat = slot.material
        if not mat: continue
        for n in mat.node_tree.nodes:
            if n.type == "BSDF_PRINCIPLED":
                bc = n.inputs["Base Color"]
                if bc.is_linked:
                    # Textur mit Farbe multiplizieren
                    src = bc.links[0].from_socket
                    mixn = mat.node_tree.nodes.new("ShaderNodeMix"); mixn.data_type = "RGBA"; mixn.blend_type = art
                    mixn.inputs["Factor"].default_value = mix
                    mat.node_tree.links.new(src, mixn.inputs[6]); mixn.inputs[7].default_value = (*rgb, 1)
                    mat.node_tree.links.new(mixn.outputs[2], bc)
                else:
                    bc.default_value = (*rgb, 1)
for o in bpy.data.objects:
    nl = o.name.lower()
    if o.type != "MESH": continue
    if "casualsuit" in nl and E.get("pulli"): faerben(o, E["pulli"])
    if ("short" in nl or "hair" in nl) and E.get("haarfarbe"): faerben(o, E["haarfarbe"], E.get("haarmix", 0.6), "MIX")

# Augenfarbe: Iris-Textur tauschen
AUGE = E.get("augen")
if AUGE:
    import glob
    kand = glob.glob(os.path.join(os.environ["USERPROFILE"], "Documents", "makehuman", "v1py3", "data", "eyes", "materials", AUGE + "_eye.png"))
    for o in bpy.data.objects:
        if o.type == "MESH" and "high-poly" in o.name.lower() and kand:
            for slot in o.material_slots:
                for n in slot.material.node_tree.nodes:
                    if n.type == "TEX_IMAGE" and n.image and "eye" in n.image.name.lower() and "normal" not in n.image.name.lower():
                        n.image = bpy.data.images.load(kand[0], check_existing=True)
# Haare: kein Alpha-Blending (Eevee zeichnet sonst Schleier)
for o in bpy.data.objects:
    if o.type == "MESH":
        for slot in o.material_slots:
            if slot.material and hasattr(slot.material, "surface_render_method"):
                slot.material.surface_render_method = "DITHERED"
kopie = XS.create_character_copy(basis)
if kopie.type == "ARMATURE":
    kopie = next(c for c in kopie.children if c.type == "MESH" and c.name.startswith("Human_export_copy") or c.name == "Human_export_copy")
print("KOPIE", kopie.name, kopie.parent.name if kopie.parent else None)
if kopie.parent and kopie.parent.type == "ARMATURE" and not E.get("fuesse_boden", True):
    # MPFB passt das Skelett nicht an "Fuesse auf den Boden" an -> ohne bauen, dann alles gemeinsam anheben
    bpy.context.view_layer.update()
    hub = -min((kopie.matrix_world @ v.co).z for v in kopie.data.vertices)
    kopie.parent.location.z += hub; bpy.context.view_layer.update()
    print("ANGEHOBEN", round(hub, 3), "head z", round((kopie.parent.matrix_world @ kopie.parent.data.bones["head"].head_local).z, 3))
mit_rig = bool(E.get("rig"))
XS.bake_modifiers_remove_helpers(kopie, bake_masks=True, bake_subdiv=False, remove_helpers=not mit_rig, also_proxy=True)
if mit_rig:  # Helfer selbst entfernen (MPFB braucht dafuer den Edit-Modus, der im Hintergrund scheitert)
    ids = [g.index for g in kopie.vertex_groups if "HelperGeometry" in g.name or "JointCubes" in g.name]
    bm = bmesh.new(); bm.from_mesh(kopie.data)
    dl = bm.verts.layers.deform.active
    weg = [v for v in bm.verts if dl and any(i in v[dl] and v[dl][i] > 0 for i in ids)]
    bmesh.ops.delete(bm, geom=weg, context="VERTS"); bm.to_mesh(kopie.data); kopie.data.update(); bm.free()
    for mo in list(kopie.modifiers):
        if mo.type == "MASK": kopie.modifiers.remove(mo)
    print("HELFER weg", len(weg))
bpy.context.view_layer.update()
kz = max((kopie.matrix_world @ v.co).z for v in kopie.data.vertices)
schnitt = kz - 0.42
teile = [o for o in bpy.data.objects if o.type == "MESH" and (o == kopie or o.parent == kopie or (kopie.parent and o.parent == kopie.parent))]
for o in teile:
    bm = bmesh.new(); bm.from_mesh(o.data)
    weg = [v for v in bm.verts if (o.matrix_world @ v.co).z < schnitt]
    if weg: bmesh.ops.delete(bm, geom=weg, context="VERTS"); bm.to_mesh(o.data); o.data.update()
    bm.free()
export = [o for o in teile if len(o.data.vertices) > 0]
for o in bpy.data.objects:
    if o.type == "MESH" and o not in export: o.hide_render = True
arm = [kopie.parent] if (kopie.parent and kopie.parent.type == "ARMATURE") else []
print("EXPORT", [(o.name, len(o.data.vertices), len(o.data.shape_keys.key_blocks) if o.data.shape_keys else 0) for o in export], "ARM", [a.name for a in arm])


# ---- Dreitagebart: Maske nach Gesichtsgeometrie, in die Hauttextur backen ----
def bart(koerper, staerke):
    import numpy as np
    me = koerper.data; mw = koerper.matrix_world
    co = np.array([tuple(mw @ v.co) for v in me.vertices])
    kopfz = co[:, 2].max()
    mitte = co[np.abs(co[:, 0]) < 0.006]
    gesicht = mitte[mitte[:, 2] > kopfz - 0.2]
    nase = gesicht[gesicht[:, 1].argmin()]
    nz, ny = nase[2], nase[1]
    x, y, z = co[:, 0], co[:, 1], co[:, 2]
    def glatt(a, b, t):  # 0 bei a, 1 bei b
        u = np.clip((t - a) / (b - a), 0, 1); return u * u * (3 - 2 * u)
    oben = nz - 0.012 - 0.03 * glatt(0.0, 0.045, np.abs(x)) + 0.045 * glatt(0.045, 0.075, np.abs(x))  # an den Seiten hoeher (Koteletten)
    m = glatt(oben + 0.008, oben - 0.012, z)                     # obere Kante weich
    m *= glatt(nz - 0.135, nz - 0.105, z)                         # unten am Hals auslaufen
    m *= glatt(ny + 0.115, ny + 0.085, y)                         # nur vordere Gesichtshaelfte
    m *= 1 - glatt(0.074, 0.082, np.abs(x)) * glatt(nz - 0.03, nz + 0.02, z)  # Ohren frei
    lip = ((x / 0.03) ** 2 + ((z - (nz - 0.036)) / 0.0125) ** 2)
    m *= glatt(0.75, 1.15, lip)                                   # Lippen frei
    attr = me.color_attributes.new("bart", "FLOAT_COLOR", "POINT")
    attr.data.foreach_set("color", np.repeat(m, 4).astype(np.float32) * np.tile([1, 1, 1, 1], len(m)).astype(np.float32))
    mat = koerper.material_slots[0].material; nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bc = bsdf.inputs["Base Color"]; quelle = bc.links[0].from_socket
    tex = bc.links[0].from_node
    while tex.type != "TEX_IMAGE":
        tex = next(l.from_node for i in tex.inputs for l in i.links)
    img = tex.image
    ca = nt.nodes.new("ShaderNodeVertexColor"); ca.layer_name = "bart"
    tc = nt.nodes.new("ShaderNodeTexCoord")
    nz1 = nt.nodes.new("ShaderNodeTexNoise"); nz1.inputs["Scale"].default_value = 2600; nz1.inputs["Detail"].default_value = 1
    nt.links.new(tc.outputs["Object"], nz1.inputs["Vector"])
    rmp = nt.nodes.new("ShaderNodeMapRange"); rmp.inputs["From Min"].default_value = 0.40; rmp.inputs["From Max"].default_value = 0.55
    nt.links.new(nz1.outputs["Fac"], rmp.inputs["Value"])
    mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"
    nt.links.new(ca.outputs["Color"], mul.inputs[0]); nt.links.new(rmp.outputs["Result"], mul.inputs[1])
    mul2 = nt.nodes.new("ShaderNodeMath"); mul2.operation = "MULTIPLY"; mul2.inputs[1].default_value = staerke
    nt.links.new(mul.outputs[0], mul2.inputs[0])
    grund = nt.nodes.new("ShaderNodeMix"); grund.data_type = "RGBA"; grund.blend_type = "MULTIPLY"   # leichter Schatten der Bartflaeche
    nt.links.new(quelle, grund.inputs[6]); grund.inputs[7].default_value = (0.66, 0.58, 0.56, 1)
    nt.links.new(ca.outputs["Color"], grund.inputs["Factor"])
    mixn = nt.nodes.new("ShaderNodeMix"); mixn.data_type = "RGBA"
    nt.links.new(mul2.outputs[0], mixn.inputs["Factor"]); nt.links.new(grund.outputs[2], mixn.inputs[6])
    mixn.inputs[7].default_value = (0.035, 0.025, 0.02, 1)
    # Backen: Diffuse-Farbe in neues Bild
    neu = bpy.data.images.new("tars_haut", img.size[0], img.size[1])
    ziel = nt.nodes.new("ShaderNodeTexImage"); ziel.image = neu; nt.nodes.active = ziel
    nt.links.new(mixn.outputs[2], bc)
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = 4
    try:
        sc.cycles.device = "GPU"
        prefs = bpy.context.preferences.addons["cycles"].preferences; prefs.compute_device_type = "OPTIX"; prefs.get_devices()
        for d in prefs.devices: d.use = True
    except Exception as e: print("GPU?", e)
    sc.render.bake.use_pass_direct = False; sc.render.bake.use_pass_indirect = False; sc.render.bake.margin = 8
    for o in bpy.data.objects: o.select_set(o == koerper)
    bpy.context.view_layer.objects.active = koerper
    with bpy.context.temp_override(object=koerper, active_object=koerper, selected_objects=[koerper]):
        r = bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"})
    print("BAKE", r)
    pfad = os.path.join(WURZEL, "quellen", "tars_haut.png"); neu.filepath_raw = pfad; neu.file_format = "PNG"; neu.save()
    # Ergebnis verdrahten, Hilfsknoten weg
    nt.links.new(ziel.outputs["Color"], bc)
    for n in (ca, tc, nz1, rmp, mul, mul2, grund, mixn): nt.nodes.remove(n)
    tex.image = neu; nt.links.new(tex.outputs["Color"], bc) if False else None
    print("BART ok", img.size[:], "nase z", round(nz, 3))

# ---- Farben ins Bild backen (glTF kennt keine Misch-Knoten) + graue Schlaefen ----
def cycles_bereit():
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; sc.cycles.samples = 4
    try:
        sc.cycles.device = "GPU"
        prefs = bpy.context.preferences.addons["cycles"].preferences; prefs.compute_device_type = "OPTIX"; prefs.get_devices()
        for d in prefs.devices: d.use = True
    except Exception as e: print("GPU?", e)
    sc.render.bake.use_pass_direct = False; sc.render.bake.use_pass_indirect = False; sc.render.bake.margin = 8

def farbe_backen(ob, name, grau=0.0):
    import numpy as np
    mat = ob.material_slots[0].material; nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bc = bsdf.inputs["Base Color"]
    if not bc.is_linked: return
    quelle = bc.links[0].from_socket
    tex = bc.links[0].from_node
    while tex.type != "TEX_IMAGE":
        tex = next(l.from_node for i in tex.inputs for l in i.links)
    img = tex.image; hilfs = []
    if grau > 0:
        me = ob.data; mw = ob.matrix_world
        co = np.array([tuple(mw @ v.co) for v in me.vertices])
        x, y, z = co[:, 0], co[:, 1], co[:, 2]; ztop = z.max(); ymitte = (y.min() + y.max()) / 2
        def glatt(a, b, t):
            u = np.clip((t - a) / (b - a), 0, 1); return u * u * (3 - 2 * u)
        m = glatt(0.05, 0.075, np.abs(x)) * glatt(ztop - 0.08, ztop - 0.12, z) * glatt(ymitte + 0.03, ymitte - 0.02, y)   # Schlaefen: Seite, unten, vorne
        attr = me.color_attributes.new("grau", "FLOAT_COLOR", "POINT")
        attr.data.foreach_set("color", np.repeat(m, 4).astype(np.float32))
        ca = nt.nodes.new("ShaderNodeVertexColor"); ca.layer_name = "grau"
        tc = nt.nodes.new("ShaderNodeTexCoord"); nzn = nt.nodes.new("ShaderNodeTexNoise"); nzn.inputs["Scale"].default_value = 900
        nt.links.new(tc.outputs["Object"], nzn.inputs["Vector"])
        mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; nt.links.new(ca.outputs["Color"], mul.inputs[0]); nt.links.new(nzn.outputs["Fac"], mul.inputs[1])
        mul2 = nt.nodes.new("ShaderNodeMath"); mul2.operation = "MULTIPLY"; mul2.inputs[1].default_value = grau * 1.6; nt.links.new(mul.outputs[0], mul2.inputs[0])
        mx = nt.nodes.new("ShaderNodeMix"); mx.data_type = "RGBA"; nt.links.new(mul2.outputs[0], mx.inputs["Factor"])
        nt.links.new(quelle, mx.inputs[6]); mx.inputs[7].default_value = (0.42, 0.40, 0.38, 1)
        quelle = mx.outputs[2]; hilfs = [ca, tc, nzn, mul, mul2, mx]
    neu = bpy.data.images.new(name, img.size[0], img.size[1], alpha=True)
    ziel = nt.nodes.new("ShaderNodeTexImage"); ziel.image = neu; nt.nodes.active = ziel
    nt.links.new(quelle, bc)
    cycles_bereit()
    for o in bpy.data.objects: o.select_set(o == ob)
    bpy.context.view_layer.objects.active = ob
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        r = bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"})
    # Alpha vom Original uebernehmen (Haarspitzen)
    if img.size[:] == neu.size[:]:
        a = np.empty(img.size[0] * img.size[1] * 4, np.float32); img.pixels.foreach_get(a)
        b = np.empty_like(a); neu.pixels.foreach_get(b); b[3::4] = a[3::4]; neu.pixels.foreach_set(b)
    neu.filepath_raw = os.path.join(WURZEL, "quellen", name + ".png"); neu.file_format = "PNG"; neu.save()
    # Originaltextur-Knoten bekommt das gebackene Bild, direkt an Base Color (Alpha-Verbindung bleibt)
    tex.image = neu; nt.links.new(tex.outputs["Color"], bc)
    for n in hilfs + [ziel]: nt.nodes.remove(n)
    for n in list(nt.nodes):
        if n.type == "MIX" and not n.outputs[2].is_linked: nt.nodes.remove(n)
    print("GEBACKEN", name, r, img.size[:])

for o in export:
    nl = o.name.lower()
    if 'casualsuit' in nl and E.get('pulli'): farbe_backen(o, 'tars_hemd')
    if ('short' in nl or 'hair' in nl) and E.get('haarfarbe'): farbe_backen(o, 'tars_haare', E.get('grau', 0))
if E.get('bart'):
    bart(next(o for o in export if o.name == 'Human_export_copy'), E['bart'])

# Probefotos
def fotos(prefix):
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x = 640; sc.render.resolution_y = 720
    sc.render.film_transparent = False
    w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.08, 0.06, 0.07, 1); w.node_tree.nodes["Background"].inputs[1].default_value = 0.4
    sc.view_settings.view_transform = "AgX"
    ziel = Vector((0, 0, kz - 0.12))
    for name, energy, loc in [("key", 110, (0.9, -1.2, kz + 0.4)), ("fill", 40, (-1.1, -0.9, kz)), ("rim", 70, (0, 1.2, kz + 0.5))]:
        ld = bpy.data.lights.new(name, "AREA"); ld.energy = energy; ld.size = 1.0
        lo = bpy.data.objects.new(name, ld); sc.collection.objects.link(lo); lo.location = loc
        lo.rotation_euler = (ziel - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    cd = bpy.data.cameras.new("cam"); cd.lens = 85
    cam = bpy.data.objects.new("cam", cd); sc.collection.objects.link(cam); sc.camera = cam
    shots = {"front": 0, "dreiviertel": 35, "seite": 80}
    for n, deg in shots.items():
        r = 1.15; a = math.radians(deg)
        cam.location = (math.sin(a) * r, -math.cos(a) * r, ziel.z + 0.02)
        cam.rotation_euler = (ziel - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(WURZEL, "daten", "tars_bau", f"{prefix}_{n}.png")
        bpy.ops.render.render(write_still=True)
    # Nahaufnahme Augen
    cd.lens = 135; cam.location = (0, -0.75, kz - 0.09); cam.rotation_euler = (Vector((0, 0, kz - 0.095)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(WURZEL, "daten", "tars_bau", f"{prefix}_augen.png"); bpy.ops.render.render(write_still=True)
fotos(E.get("foto", NAME))

if E.get("export"):
    for o in bpy.data.objects: o.select_set(o in export or o in arm)
    glb = os.path.join(WURZEL, "koepfe", NAME + ".glb")
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_apply=False,
                              export_morph=True, export_morph_normal=False, export_animations=False, export_skins=bool(arm),
                              export_yup=True, export_image_format="AUTO")
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WURZEL, "quellen", NAME + ".blend"), copy=True)
    print("@@JSON@@" + json.dumps({"glb": glb, "mb": round(os.path.getsize(glb) / 1e6, 1)}))
print("@@JSON@@" + json.dumps({"ok": True}))
