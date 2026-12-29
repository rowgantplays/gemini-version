RAPID TAXI SIMULATOR — EXTERNAL GLB VEHICLE MODELS
===================================================

Drop binary glTF 2.0 (.glb) vehicle files into this folder to load them by path
inside Showroom -> "3D Model (.GLB)", or import any .glb file directly from your
device using the in-game importer (stored offline in browser/Android storage).

Recommended filenames (matching the built-in presets):
  - swift_dzire_taxi.glb       -> Maruti Suzuki Swift Dzire Taxi   (slot: taxi)
  - honda_activa_white.glb     -> White Honda Activa Scooter       (slot: scooter)
  - indian_auto_rickshaw.glb   -> Indian Auto-Rickshaw             (slot: auto)
  - indian_bike.glb            -> Commuter / Sports Bike           (slot: motorcycle)
  - city_bus.glb               -> BMTC City Bus                    (slot: citybus)
  - highway_coach.glb          -> Highway Coach / Truck            (slot: sleeper)
  - city_hatchback.glb         -> Compact City Hatchback           (slot: hatchback)
  - executive_sedan.glb        -> Executive Prime Sedan / SUV      (slot: modern)

Tips for best results on desktop & Android:
  - Export as binary .glb (glTF 2.0) with embedded textures.
  - Keep triangle count under 40,000 tris and file size under 25 MB for mobile.
  - Name wheel meshes/groups with Wheel_FL, Wheel_FR, Wheel_RL, Wheel_RR so front
    steering and wheel spin attach automatically.
  - If a file fails to load, the game automatically falls back to the built-in model.
