# Mimik – realistischen Testkopf mit MPFB bauen (TARS & Schrubbi, 23.12.2026)
# Aufruf (Hintergrund):  blender -b --python-exit-code 1 -P bau_mensch.py -- [--name mensch01] [--frau]
# Ergebnis: koepfe\<name>.glb (Kopf + Schultern, 52 ARKit-Formen + Mundformen als Morph-Targets)
#           quellen\<name>.blend (zum Nacharbeiten)
# Alle Assets CC0: MakeHuman/MPFB-Kernassets, Brauen Mind_Eyebrows_01 (Mindfront), Kleidung male/female_casualsuit01.
# Braucht in den MPFB-Einstellungen mh_user_data = Dokumente\makehuman\v1py3\data .
import bpy, sys, os, json, importlib, bmesh

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
NAME = argv[argv.index("--name") + 1] if "--name" in argv else "mensch01"
FRAU = "--frau" in argv
WURZEL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ZIEL_GLB = os.path.join(WURZEL, "koepfe", NAME + ".glb")
ZIEL_BLEND = os.path.join(WURZEL, "quellen", NAME + ".blend")

m = importlib.import_module("bl_ext.blender_org.mpfb.services")
HumanService, FaceService, TargetService, ExportService = m.HumanService, m.FaceService, m.TargetService, m.ExportService

# leere Szene (nur unsere eigenen Daten)
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)

info = HumanService._create_default_human_info_dict()
info["phenotype"].update({"gender": 0.0 if FRAU else 1.0, "age": 0.5, "muscle": 0.5, "weight": 0.5,
                          "race": {"caucasian": 0.8, "african": 0.1, "asian": 0.1}})
haut = "young_caucasian_female/young_caucasian_female.mhmat" if FRAU else "young_caucasian_male/young_caucasian_male.mhmat"
info.update({
    "eyes": "high-poly/high-poly.mhclo", "eyebrows": "Mind_Eyebrows_01/mind_eyebrows_01.mhclo", "eyelashes": "eyelashes01/eyelashes01.mhclo",
    "teeth": "teeth_base/teeth_base.mhclo", "tongue": "tongue01/tongue01.mhclo",
    "hair": ("long01/long01.mhclo" if FRAU else "short02/short02.mhclo"),
    "clothes": [("female_casualsuit01/female_casualsuit01.mhclo" if FRAU else "male_casualsuit01/male_casualsuit01.mhclo")],
    "skin_mhmat": haut, "skin_material_type": "MAKESKIN", "eyes_material_type": "MAKESKIN", "alternative_materials": {},
})
einst = {"mask_helpers": True, "detailed_helpers": False, "extra_vertex_groups": True, "feet_on_ground": True, "scale": 0.1,
         "subdiv_levels": 0, "load_clothes": True, "material_instances": False, "bodypart_deep_search": True,
         "clothes_deep_search": False, "override_skin_model": "PRESET", "override_clothes_model": "PRESET",
         "override_eyes_model": "PRESET", "override_rig": "NONE"}
basis = HumanService.deserialize_from_dict(info, einst)
print("MENSCH", basis.name, len(basis.data.vertices))

# Körperform (Makro-Formen) fest einbacken, dann Gesichtsformen laden und auf Augen/Wimpern/Brauen/Zähne übertragen
TargetService.bake_targets(basis)
FaceService.load_targets(basis, load_microsoft_visemes=True, load_meta_visemes=False, load_arkit_faceunits=True)
FaceService.interpolate_targets(basis)
print("FORMEN", len(basis.data.shape_keys.key_blocks) if basis.data.shape_keys else 0)

# Exportkopie: Modifikatoren/Masken einbacken, Helfer weg (Formen bleiben erhalten)
kopie = ExportService.create_character_copy(basis)
ExportService.bake_modifiers_remove_helpers(kopie, bake_masks=True, bake_subdiv=False, remove_helpers=True, also_proxy=True)
bpy.context.view_layer.update()

# Kopfhöhe bestimmen (höchster Punkt) und alles unterhalb der Schultern entfernen
kz = max((kopie.matrix_world @ v.co).z for v in kopie.data.vertices)
schnitt = kz - 0.42
teile = [o for o in bpy.data.objects if o.type == "MESH" and (o == kopie or o.parent == kopie or (kopie.parent and o.parent == kopie.parent))]
for o in teile:
    bm = bmesh.new(); bm.from_mesh(o.data)
    weg = [v for v in bm.verts if (o.matrix_world @ v.co).z < schnitt]
    if weg:
        bmesh.ops.delete(bm, geom=weg, context="VERTS")
        bm.to_mesh(o.data); o.data.update()
    bm.free()
# leere oder unbenutzte Objekte (Original-Basismesh, Original-Teile) aus dem Export nehmen
export = [o for o in teile if len(o.data.vertices) > 0]
for o in bpy.data.objects:
    o.select_set(o in export)
print("EXPORT", [(o.name, len(o.data.vertices), len(o.data.shape_keys.key_blocks) if o.data.shape_keys else 0) for o in export])

os.makedirs(os.path.dirname(ZIEL_GLB), exist_ok=True); os.makedirs(os.path.dirname(ZIEL_BLEND), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=ZIEL_GLB, export_format="GLB", use_selection=True, export_apply=False,
                          export_morph=True, export_morph_normal=False, export_animations=False, export_skins=False,
                          export_yup=True, export_image_format="AUTO")
bpy.ops.wm.save_as_mainfile(filepath=ZIEL_BLEND, copy=True)
print("@@JSON@@" + json.dumps({"ok": True, "glb": ZIEL_GLB, "mb": round(os.path.getsize(ZIEL_GLB) / 1e6, 1)}))
