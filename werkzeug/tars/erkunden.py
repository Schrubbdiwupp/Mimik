import bpy, importlib, json
m = importlib.import_module("bl_ext.blender_org.mpfb.services")
info = m.HumanService._create_default_human_info_dict()
print("KEYS", list(info.keys()))
print("TARGETS_SAMPLE", json.dumps(info.get("targets"))[:300])
ts = m.TargetService
names = [n for n in dir(ts) if not n.startswith("_")]
print("TS", names)
try:
    cats = ts.get_target_stack if hasattr(ts,"get_target_stack") else None
except Exception as e: print(e)
