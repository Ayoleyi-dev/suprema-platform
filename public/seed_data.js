/*
 * Suprema Livestock & Genetics: canonical seed dataset.
 * Single source of truth: backend/seed.py loads this file into SQLite, and the
 * static demo mode (no backend) boots from it with localStorage persistence.
 * Keep it strict JSON after the assignment so Python can parse it directly.
 * Transactional records use offset_minutes (relative to seeding time).
 */
window.SUPREMA_SEED = {
  "meta": {
    "brand": "Suprema Livestock & Genetics",
    "tagline": "Livestock • Genetics • Performance",
    "city": "Lagos, Nigeria",
    "seed_version": "2026.12.11",
    "currency": {
      "base": "NGN",
      "rates": {
        "NGN": 1,
        "GBP": 2050,
        "USD": 1620
      }
    },
    "processing_fee_ngn": 15000,
    "dressing_pct": {
      "Rams": 0.48,
      "Rare Goats": 0.46
    },
    "delivery_zones": [
      {
        "id": "collect",
        "name": "Collect at Suprema Front Desk",
        "fee_ngn": 0
      },
      {
        "id": "lekki",
        "name": "Lekki / Ajah / Sangotedo",
        "fee_ngn": 8000
      },
      {
        "id": "vi",
        "name": "Victoria Island / Ikoyi",
        "fee_ngn": 7000
      },
      {
        "id": "ikeja",
        "name": "Ikeja / GRA / Maryland",
        "fee_ngn": 6000
      },
      {
        "id": "surulere",
        "name": "Surulere / Yaba / Ebute-Metta",
        "fee_ngn": 6000
      },
      {
        "id": "festac",
        "name": "Festac / Amuwo-Odofin",
        "fee_ngn": 9000
      },
      {
        "id": "ikorodu",
        "name": "Ikorodu / Ketu / Ojota",
        "fee_ngn": 9000
      },
      {
        "id": "epe",
        "name": "Epe / Ibeju-Lekki",
        "fee_ngn": 12000
      }
    ],
    "delivery_slots": [
      "8:00 AM – 10:00 AM",
      "10:00 AM – 12:00 PM",
      "2:00 PM – 4:00 PM"
    ],
    "maternity_stages": [
      "Pregnant - Indoor Ward",
      "New Mother + Kid - Week 2",
      "Ready for Outdoor Pen",
      "Released to Outdoor Pen"
    ],
    "status_flows": {
      "orders": [
        "Pending",
        "Dispatched",
        "Completed"
      ],
      "group_buys": [
        "Pending",
        "Dispatched",
        "Completed"
      ],
      "ai_bookings": [
        "Pending",
        "Confirmed",
        "Completed"
      ],
      "wholesale": [
        "Pending",
        "Contacted",
        "Active"
      ]
    },
    "herd": {
      "total": 162,
      "breakdown": [
        {
          "label": "Retail Stock",
          "count": 104
        },
        {
          "label": "Maternity & Nursery",
          "count": 31
        },
        {
          "label": "Elite Studs",
          "count": 9
        },
        {
          "label": "Boarded Athletes",
          "count": 18
        }
      ]
    },
    "fleet": [
      {
        "name": "Vehicle 1",
        "detail": "Livestock rig · Mainland & Island routes",
        "status": "Active"
      },
      {
        "name": "Vehicle 2",
        "detail": "Chilled processed-meat van",
        "status": "Incoming Jan"
      }
    ],
    "champion_cam": {
      "owner": "Chief Adewale",
      "owner_location": "London, UK",
      "plan": "Active Conditioning Plan",
      "plan_fee_ngn": 120000,
      "plan_week": 4,
      "plan_weeks": 8,
      "athlete": {
        "id": "SUP-A07",
        "name": "Kabiyesi",
        "breed": "Balami × Uda",
        "target_kg": 74,
        "event": "Eid-el-Kabir Showcase"
      },
      "bays": [
        {
          "id": 1,
          "label": "TREADMILL BAY 1",
          "animal": "SUP-A07 · Kabiyesi (Balami × Uda)",
          "speed_kmh": 4.5,
          "incline_pct": 3,
          "heart_bpm": 96,
          "image": "assets/img/cam-bay1.jpg"
        },
        {
          "id": 2,
          "label": "TREADMILL BAY 2",
          "animal": "SUP-A11 · Aremo (Giant Exotic Buck)",
          "speed_kmh": 3.8,
          "incline_pct": 5,
          "heart_bpm": 104,
          "image": "assets/img/cam-bay2.jpg"
        }
      ],
      "progress": [
        {
          "week": "Week 1",
          "weight_kg": 64.0,
          "stamina_min": 18
        },
        {
          "week": "Week 2",
          "weight_kg": 66.4,
          "stamina_min": 23
        },
        {
          "week": "Week 3",
          "weight_kg": 68.9,
          "stamina_min": 29
        },
        {
          "week": "Week 4",
          "weight_kg": 71.0,
          "stamina_min": 35
        }
      ],
      "salt_lick_g": [
        {
          "day": "Thu",
          "g": 38
        },
        {
          "day": "Fri",
          "g": 41
        },
        {
          "day": "Sat",
          "g": 44
        },
        {
          "day": "Sun",
          "g": 40
        },
        {
          "day": "Mon",
          "g": 46
        },
        {
          "day": "Tue",
          "g": 45
        },
        {
          "day": "Wed",
          "g": 48
        }
      ],
      "vet_clearance": {
        "date": "2026-12-08",
        "by": "Dr. Tolu Bankole, DVM",
        "result": "Cleared for conditioning",
        "notes": "Heart, lungs & hooves normal · Body condition 3.5 / 5"
      },
      "milestones": [
        {
          "label": "Arrival health screen",
          "done": true
        },
        {
          "label": "Treadmill acclimatisation",
          "done": true
        },
        {
          "label": "Weight target 70kg",
          "done": true
        },
        {
          "label": "Show grooming & horn polish",
          "done": false
        },
        {
          "label": "Final weigh-in & dispatch to owner's family",
          "done": false
        }
      ]
    },
    "image_credits": [
      {
        "files": "sup-014.jpg, sup-014-face.jpg",
        "title": "Balami",
        "author": "Ibrahimassoumane",
        "license": "CC BY-SA 4.0",
        "source": "https://commons.wikimedia.org/wiki/File:Balami.jpg"
      },
      {
        "files": "sup-029.jpg, sup-029-face.jpg",
        "title": "Huda Ram",
        "author": "Atibrarian",
        "license": "CC BY-SA 4.0",
        "source": "https://commons.wikimedia.org/wiki/File:Huda_Ram.jpg"
      },
      {
        "files": "sup-041.jpg, sup-041-face.jpg",
        "title": "Yankasa",
        "author": "BuhariHabibu",
        "license": "CC BY-SA 4.0",
        "source": "https://commons.wikimedia.org/wiki/File:Yankasa_IMG_20200418_175545-1.jpg"
      },
      {
        "files": "sup-052.jpg, sup-052-face.jpg",
        "title": "Boer goat",
        "author": "Lazarus000",
        "license": "CC BY-SA 4.0",
        "source": "https://commons.wikimedia.org/wiki/File:Boer_goat.jpg"
      },
      {
        "files": "sup-063.jpg, sup-063-face.jpg",
        "title": "Mouton Balami",
        "author": "Ibrahimassoumane",
        "license": "CC BY-SA 4.0",
        "source": "https://commons.wikimedia.org/wiki/File:Mouton_Balami.jpg"
      },
      {
        "files": "sup-077.jpg, sup-077-face.jpg",
        "title": "Mouton",
        "author": "Ibrahimassoumane",
        "license": "CC BY-SA 4.0",
        "source": "https://commons.wikimedia.org/wiki/File:Mouton.jpg"
      },
      {
        "files": "stud-garut.jpg",
        "title": "Ngaben (Ngadu Domba)",
        "author": "Yuli Mulyadi Setiabudi",
        "license": "CC BY-SA 4.0",
        "source": "https://commons.wikimedia.org/wiki/File:Ngaben_(Ngadu_Domba).jpg"
      },
      {
        "files": "stud-goat-sire.jpg",
        "title": "Boer goat at Kalakamati Farm",
        "author": "Mompati Dikunwane",
        "license": "CC BY-SA 4.0",
        "source": "https://commons.wikimedia.org/wiki/File:Boer_goat_at_Kalakamati_Farm_6.jpg"
      },
      {
        "files": "hero-flock.jpg",
        "title": "Troupeau de Balami",
        "author": "Ibrahimassoumane",
        "license": "CC BY-SA 4.0",
        "source": "https://commons.wikimedia.org/wiki/File:Troupeau_de_Balami.jpg"
      },
      {
        "files": "facility-pen.jpg",
        "title": "Moutons au Niger",
        "author": "Amadouibrahim2",
        "license": "CC BY-SA 4.0",
        "source": "https://commons.wikimedia.org/wiki/File:Moutons_au_Niger.jpg"
      },
      {
        "files": "cam-bay1.jpg",
        "title": "Moutons Balami Maradi",
        "author": "Ibrahimassoumane",
        "license": "CC BY-SA 4.0",
        "source": "https://commons.wikimedia.org/wiki/File:Moutons_Balami_Maradi.jpg"
      },
      {
        "files": "cam-bay2.jpg",
        "title": "Boer Goat",
        "author": "Lil Shepherd from United Kingdom",
        "license": "CC BY 2.0",
        "source": "https://commons.wikimedia.org/wiki/File:Boer_Goat_(49944899088).jpg"
      },
      {
        "files": "maternity-ward.jpg",
        "title": "Red Sokoto Goats",
        "author": "BuhariHabibu",
        "license": "CC BY-SA 4.0",
        "source": "https://commons.wikimedia.org/wiki/File:Red_Sokoto_Goats_by_Buhari_Habibu.jpg"
      }
    ]
  },
  "animals": [
    {
      "id": "SUP-014",
      "name": "Balami Prime Ram",
      "breed": "Balami",
      "category": "Rams",
      "event_ready": true,
      "weight_kg": 78,
      "price_ngn": 380000,
      "status": "Available",
      "age_months": 28,
      "sex": "Ram",
      "pen": "Pen A1 · Show Row",
      "headline": "Flagship Sahelian frame with a full double-curl crown.",
      "description": "A towering pure Balami with a deep chest, long clean legs and a heavy spiral horn set. Ten weeks on Suprema Conditioning Feed and multivitamin salt licks have built dense, even muscle. A centrepiece ram for Sallah, weddings and corporate gifting.",
      "images": {
        "profile": "assets/img/sup-014.jpg",
        "face": "assets/img/sup-014-face.jpg"
      },
      "scale": {
        "reading_kg": 78.0,
        "weighed_at": "2026-12-09T08:12:00",
        "scale_id": "SCALE-02 · calibrated 01 Dec 2026"
      },
      "vet": {
        "cleared": "2026-12-08",
        "by": "Dr. Tolu Bankole, DVM",
        "certificate": "VC-26-1214"
      },
      "passport": {
        "sire": "SUP-S03 · Balami Titan",
        "dam": "SUP-F044 · Balami ewe",
        "genetics": "Pure Balami · 3-generation pedigree verified",
        "birth": "2024-08-14",
        "microchip": "985 141 000 214 014",
        "weights": [
          {
            "date": "2026-09-10",
            "kg": 61.3
          },
          {
            "date": "2026-10-10",
            "kg": 65.8
          },
          {
            "date": "2026-11-09",
            "kg": 71.4
          },
          {
            "date": "2026-12-09",
            "kg": 78
          }
        ],
        "vaccinations": [
          {
            "date": "2026-03-02",
            "treatment": "PPR vaccine (Peste des Petits Ruminants)",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-06-10",
            "treatment": "Clostridial CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-11-20",
            "treatment": "Deworming: Albendazole + faecal egg count",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-12-08",
            "treatment": "Pre-sale health & hoof clearance",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      },
      "listed": true,
      "reserved_by": null
    },
    {
      "id": "SUP-029",
      "name": "Uda Heritage Ram",
      "breed": "Uda",
      "category": "Rams",
      "event_ready": false,
      "weight_kg": 62,
      "price_ngn": 295000,
      "status": "Available",
      "age_months": 22,
      "sex": "Ram",
      "pen": "Pen A3",
      "headline": "The classic two-tone Uda: dark forequarters, white hindquarters.",
      "description": "Hardy Uda heritage stock from Sokoto lines, raised indoors on clean, dry bedding. Lean, flavourful meat and a striking coat that photographs beautifully. Calm and easy to handle for home delivery.",
      "images": {
        "profile": "assets/img/sup-029.jpg",
        "face": "assets/img/sup-029-face.jpg"
      },
      "scale": {
        "reading_kg": 62.0,
        "weighed_at": "2026-12-09T08:26:00",
        "scale_id": "SCALE-02 · calibrated 01 Dec 2026"
      },
      "vet": {
        "cleared": "2026-12-08",
        "by": "Dr. Tolu Bankole, DVM",
        "certificate": "VC-26-1229"
      },
      "passport": {
        "sire": "SUP-S07 · Uda Sokoto Line",
        "dam": "SUP-F061 · Uda ewe",
        "genetics": "Pure Uda · Sokoto heritage line",
        "birth": "2025-02-03",
        "microchip": "985 141 000 214 029",
        "weights": [
          {
            "date": "2026-09-10",
            "kg": 48.8
          },
          {
            "date": "2026-10-10",
            "kg": 52.4
          },
          {
            "date": "2026-11-09",
            "kg": 56.8
          },
          {
            "date": "2026-12-09",
            "kg": 62
          }
        ],
        "vaccinations": [
          {
            "date": "2026-04-11",
            "treatment": "PPR vaccine (Peste des Petits Ruminants)",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-07-02",
            "treatment": "Clostridial CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-11-21",
            "treatment": "Deworming: Albendazole + faecal egg count",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-12-08",
            "treatment": "Pre-sale health & hoof clearance",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      },
      "listed": true,
      "reserved_by": null
    },
    {
      "id": "SUP-041",
      "name": "Yankasa Event Ram",
      "breed": "Yankasa",
      "category": "Rams",
      "event_ready": true,
      "weight_kg": 46,
      "price_ngn": 210000,
      "status": "Available",
      "age_months": 16,
      "sex": "Ram",
      "pen": "Pen B2",
      "headline": "Compact, well-fleshed and celebration-ready.",
      "description": "White-bodied Yankasa with the breed's signature dark eye patches. The sweet spot for family celebrations and naming ceremonies: easy to handle, quick to dispatch and generous for its size.",
      "images": {
        "profile": "assets/img/sup-041.jpg",
        "face": "assets/img/sup-041-face.jpg"
      },
      "scale": {
        "reading_kg": 46.0,
        "weighed_at": "2026-12-09T08:41:00",
        "scale_id": "SCALE-01 · calibrated 01 Dec 2026"
      },
      "vet": {
        "cleared": "2026-12-08",
        "by": "Dr. Emeka Nwosu, DVM",
        "certificate": "VC-26-1241"
      },
      "passport": {
        "sire": "SUP-S11 · Yankasa Kano Line",
        "dam": "SUP-F079 · Yankasa ewe",
        "genetics": "Pure Yankasa · Kano line",
        "birth": "2025-08-19",
        "microchip": "985 141 000 214 041",
        "weights": [
          {
            "date": "2026-09-10",
            "kg": 34.5
          },
          {
            "date": "2026-10-10",
            "kg": 37.6
          },
          {
            "date": "2026-11-09",
            "kg": 41.4
          },
          {
            "date": "2026-12-09",
            "kg": 46
          }
        ],
        "vaccinations": [
          {
            "date": "2026-05-06",
            "treatment": "PPR vaccine (Peste des Petits Ruminants)",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-08-14",
            "treatment": "Clostridial CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-11-22",
            "treatment": "Deworming: Albendazole + faecal egg count",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-12-08",
            "treatment": "Pre-sale health & hoof clearance",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      },
      "listed": true,
      "reserved_by": null
    },
    {
      "id": "SUP-052",
      "name": "Suprema Giant Exotic Goat",
      "breed": "Suprema Exotic Cross",
      "category": "Rare Goats",
      "event_ready": true,
      "weight_kg": 74,
      "price_ngn": 340000,
      "status": "Available",
      "age_months": 24,
      "sex": "Buck",
      "pen": "Pen G1 · Rare Goats",
      "headline": "Rare oversized buck with nearly twice the frame of a local goat.",
      "description": "An exotic-cross buck from Suprema's own genetics programme: broad, blocky frame, heavy hindquarters and a calm temperament. One of very few goats of this size available in Lagos, and a real talking point at any event.",
      "images": {
        "profile": "assets/img/sup-052.jpg",
        "face": "assets/img/sup-052-face.jpg"
      },
      "scale": {
        "reading_kg": 74.0,
        "weighed_at": "2026-12-09T09:03:00",
        "scale_id": "SCALE-02 · calibrated 01 Dec 2026"
      },
      "vet": {
        "cleared": "2026-12-08",
        "by": "Dr. Tolu Bankole, DVM",
        "certificate": "VC-26-1252"
      },
      "passport": {
        "sire": "STUD-GEG-02 · Giant Exotic Sire (AI)",
        "dam": "SUP-F102 · Red Sokoto doe",
        "genetics": "Suprema Exotic Cross (F2) · AI-sired",
        "birth": "2024-12-01",
        "microchip": "985 141 000 214 052",
        "weights": [
          {
            "date": "2026-09-10",
            "kg": 58.2
          },
          {
            "date": "2026-10-10",
            "kg": 62.5
          },
          {
            "date": "2026-11-09",
            "kg": 67.8
          },
          {
            "date": "2026-12-09",
            "kg": 74
          }
        ],
        "vaccinations": [
          {
            "date": "2026-03-18",
            "treatment": "PPR vaccine (Peste des Petits Ruminants)",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-06-25",
            "treatment": "Clostridial CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-11-23",
            "treatment": "Deworming: Albendazole + faecal egg count",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-12-08",
            "treatment": "Pre-sale health & hoof clearance",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      },
      "listed": true,
      "reserved_by": null
    },
    {
      "id": "SUP-063",
      "name": "Balami Feast Ram",
      "breed": "Balami",
      "category": "Rams",
      "event_ready": true,
      "weight_kg": 68,
      "price_ngn": 330000,
      "status": "Available",
      "age_months": 25,
      "sex": "Ram",
      "pen": "Pen A2",
      "headline": "Big-occasion Balami with a generous dressed yield.",
      "description": "Long-bodied Balami finished for feasts, with excellent dressed-meat yield, tidy fat cover and a proud, upright carriage. Ideal for a group-buy split across four families.",
      "images": {
        "profile": "assets/img/sup-063.jpg",
        "face": "assets/img/sup-063-face.jpg"
      },
      "scale": {
        "reading_kg": 68.0,
        "weighed_at": "2026-12-09T09:17:00",
        "scale_id": "SCALE-02 · calibrated 01 Dec 2026"
      },
      "vet": {
        "cleared": "2026-12-08",
        "by": "Dr. Emeka Nwosu, DVM",
        "certificate": "VC-26-1263"
      },
      "passport": {
        "sire": "SUP-S03 · Balami Titan (AI)",
        "dam": "SUP-F052 · Balami ewe",
        "genetics": "Pure Balami · AI-sired",
        "birth": "2024-11-07",
        "microchip": "985 141 000 214 063",
        "weights": [
          {
            "date": "2026-09-10",
            "kg": 53.4
          },
          {
            "date": "2026-10-10",
            "kg": 57.4
          },
          {
            "date": "2026-11-09",
            "kg": 62.3
          },
          {
            "date": "2026-12-09",
            "kg": 68
          }
        ],
        "vaccinations": [
          {
            "date": "2026-03-09",
            "treatment": "PPR vaccine (Peste des Petits Ruminants)",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-06-17",
            "treatment": "Clostridial CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-11-24",
            "treatment": "Deworming: Albendazole + faecal egg count",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-12-08",
            "treatment": "Pre-sale health & hoof clearance",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      },
      "listed": true,
      "reserved_by": null
    },
    {
      "id": "SUP-077",
      "name": "Savanna Compact Ram",
      "breed": "Savanna Composite",
      "category": "Rams",
      "event_ready": false,
      "weight_kg": 42,
      "price_ngn": 190000,
      "status": "Available",
      "age_months": 14,
      "sex": "Ram",
      "pen": "Pen B4",
      "headline": "Smart value: lean, healthy and perfectly portioned.",
      "description": "A compact savanna-type ram with a tight frame and lean meat. Ideal for smaller households, office end-of-year parties or a first Suprema order.",
      "images": {
        "profile": "assets/img/sup-077.jpg",
        "face": "assets/img/sup-077-face.jpg"
      },
      "scale": {
        "reading_kg": 42.0,
        "weighed_at": "2026-12-09T09:30:00",
        "scale_id": "SCALE-01 · calibrated 01 Dec 2026"
      },
      "vet": {
        "cleared": "2026-12-08",
        "by": "Dr. Emeka Nwosu, DVM",
        "certificate": "VC-26-1277"
      },
      "passport": {
        "sire": "SUP-S14 · Savanna Composite",
        "dam": "SUP-F093 · Savanna ewe",
        "genetics": "Savanna Composite · farm-bred",
        "birth": "2025-10-02",
        "microchip": "985 141 000 214 077",
        "weights": [
          {
            "date": "2026-09-10",
            "kg": 30.7
          },
          {
            "date": "2026-10-10",
            "kg": 33.8
          },
          {
            "date": "2026-11-09",
            "kg": 37.5
          },
          {
            "date": "2026-12-09",
            "kg": 42
          }
        ],
        "vaccinations": [
          {
            "date": "2026-05-20",
            "treatment": "PPR vaccine (Peste des Petits Ruminants)",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-08-28",
            "treatment": "Clostridial CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-11-25",
            "treatment": "Deworming: Albendazole + faecal egg count",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-12-08",
            "treatment": "Pre-sale health & hoof clearance",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      },
      "listed": true,
      "reserved_by": null
    },
    {
      "id": "SUP-008",
      "name": "Balami Celebration Ram",
      "breed": "Balami",
      "category": "Rams",
      "event_ready": true,
      "weight_kg": 72,
      "price_ngn": 360000,
      "status": "Sold",
      "reserved_by": "ORD-1001",
      "listed": false,
      "age_months": 0,
      "sex": "Ram",
      "pen": "Delivered",
      "headline": "Sold this week.",
      "description": "Passport for an animal already committed to a customer.",
      "images": {},
      "scale": {
        "reading_kg": 72.0,
        "weighed_at": "2026-12-05T08:00:00",
        "scale_id": "SCALE-02"
      },
      "vet": {
        "cleared": "2026-12-04",
        "by": "Dr. Tolu Bankole, DVM",
        "certificate": "VC-26-0080"
      },
      "passport": {
        "sire": "SUP-S03 · Balami Titan",
        "dam": "Suprema ewe line",
        "genetics": "Pure Balami",
        "birth": "2024-07-22",
        "microchip": "985 141 000 214 008",
        "weights": [
          {
            "date": "2026-09-05",
            "kg": 56.5
          },
          {
            "date": "2026-10-05",
            "kg": 60.7
          },
          {
            "date": "2026-11-04",
            "kg": 65.9
          },
          {
            "date": "2026-12-04",
            "kg": 72
          }
        ],
        "vaccinations": [
          {
            "date": "2026-03-02",
            "treatment": "PPR vaccine (Peste des Petits Ruminants)",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-06-10",
            "treatment": "Clostridial CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-11-18",
            "treatment": "Deworming: Albendazole + faecal egg count",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-12-04",
            "treatment": "Pre-sale health & hoof clearance",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      }
    },
    {
      "id": "SUP-011",
      "name": "Balami Family Ram",
      "breed": "Balami",
      "category": "Rams",
      "event_ready": true,
      "weight_kg": 70,
      "price_ngn": 350000,
      "status": "Reserved",
      "reserved_by": "SUP-7K2Q",
      "listed": false,
      "age_months": 0,
      "sex": "Ram",
      "pen": "Dispatch bay",
      "headline": "Reserved this week.",
      "description": "Passport for an animal already committed to a customer.",
      "images": {},
      "scale": {
        "reading_kg": 70.0,
        "weighed_at": "2026-12-05T08:00:00",
        "scale_id": "SCALE-02"
      },
      "vet": {
        "cleared": "2026-12-04",
        "by": "Dr. Tolu Bankole, DVM",
        "certificate": "VC-26-0110"
      },
      "passport": {
        "sire": "SUP-S03 · Balami Titan",
        "dam": "Suprema ewe line",
        "genetics": "Pure Balami · AI-sired",
        "birth": "2024-08-02",
        "microchip": "985 141 000 214 011",
        "weights": [
          {
            "date": "2026-09-05",
            "kg": 55.0
          },
          {
            "date": "2026-10-05",
            "kg": 59.1
          },
          {
            "date": "2026-11-04",
            "kg": 64.1
          },
          {
            "date": "2026-12-04",
            "kg": 70
          }
        ],
        "vaccinations": [
          {
            "date": "2026-03-02",
            "treatment": "PPR vaccine (Peste des Petits Ruminants)",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-06-10",
            "treatment": "Clostridial CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-11-18",
            "treatment": "Deworming: Albendazole + faecal egg count",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-12-04",
            "treatment": "Pre-sale health & hoof clearance",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      }
    },
    {
      "id": "SUP-021",
      "name": "Uda Classic Ram",
      "breed": "Uda",
      "category": "Rams",
      "event_ready": true,
      "weight_kg": 60,
      "price_ngn": 285000,
      "status": "Reserved",
      "reserved_by": "ORD-1003",
      "listed": false,
      "age_months": 0,
      "sex": "Ram",
      "pen": "Dispatch bay",
      "headline": "Reserved this week.",
      "description": "Passport for an animal already committed to a customer.",
      "images": {},
      "scale": {
        "reading_kg": 60.0,
        "weighed_at": "2026-12-05T08:00:00",
        "scale_id": "SCALE-02"
      },
      "vet": {
        "cleared": "2026-12-04",
        "by": "Dr. Tolu Bankole, DVM",
        "certificate": "VC-26-0210"
      },
      "passport": {
        "sire": "Farm sire",
        "dam": "Suprema ewe line",
        "genetics": "Pure Uda",
        "birth": "2025-01-15",
        "microchip": "985 141 000 214 021",
        "weights": [
          {
            "date": "2026-09-05",
            "kg": 47.1
          },
          {
            "date": "2026-10-05",
            "kg": 50.6
          },
          {
            "date": "2026-11-04",
            "kg": 54.9
          },
          {
            "date": "2026-12-04",
            "kg": 60
          }
        ],
        "vaccinations": [
          {
            "date": "2026-03-02",
            "treatment": "PPR vaccine (Peste des Petits Ruminants)",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-06-10",
            "treatment": "Clostridial CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-11-18",
            "treatment": "Deworming: Albendazole + faecal egg count",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-12-04",
            "treatment": "Pre-sale health & hoof clearance",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      }
    },
    {
      "id": "SUP-035",
      "name": "Yankasa Naming-Day Ram",
      "breed": "Yankasa",
      "category": "Rams",
      "event_ready": true,
      "weight_kg": 45,
      "price_ngn": 205000,
      "status": "Reserved",
      "reserved_by": "ORD-1005",
      "listed": false,
      "age_months": 0,
      "sex": "Ram",
      "pen": "Dispatch bay",
      "headline": "Reserved this week.",
      "description": "Passport for an animal already committed to a customer.",
      "images": {},
      "scale": {
        "reading_kg": 45.0,
        "weighed_at": "2026-12-05T08:00:00",
        "scale_id": "SCALE-02"
      },
      "vet": {
        "cleared": "2026-12-04",
        "by": "Dr. Tolu Bankole, DVM",
        "certificate": "VC-26-0350"
      },
      "passport": {
        "sire": "Farm sire",
        "dam": "Suprema ewe line",
        "genetics": "Pure Yankasa",
        "birth": "2025-07-30",
        "microchip": "985 141 000 214 035",
        "weights": [
          {
            "date": "2026-09-05",
            "kg": 35.4
          },
          {
            "date": "2026-10-05",
            "kg": 38.0
          },
          {
            "date": "2026-11-04",
            "kg": 41.2
          },
          {
            "date": "2026-12-04",
            "kg": 45
          }
        ],
        "vaccinations": [
          {
            "date": "2026-03-02",
            "treatment": "PPR vaccine (Peste des Petits Ruminants)",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-06-10",
            "treatment": "Clostridial CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-11-18",
            "treatment": "Deworming: Albendazole + faecal egg count",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-12-04",
            "treatment": "Pre-sale health & hoof clearance",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      }
    }
  ],
  "agro_products": [
    {
      "id": "AGR-001",
      "name": "Suprema Multivitamin Salt Lick",
      "short": "Salt Lick Block · 5kg",
      "flagship": true,
      "price_ngn": 10000,
      "imported_avg_ngn": 40000,
      "unit_cost_ngn": 3200,
      "stock": 240,
      "unit": "block",
      "visual": "saltlick",
      "description": "Animals reject raw multivitamin powders. Suprema's R&D team binds essential minerals and vitamins (zinc, selenium, copper, cobalt, vitamins A, D3 and E) into a palatable salt block they lick by instinct, so every animal self-doses every day.",
      "benefits": [
        "Self-dosing: no drenching or forced feeding",
        "Stronger hooves, coat and fertility",
        "Weather-hardened block lasts 3–4 weeks per pen"
      ],
      "wholesale": [
        {
          "min_units": 10,
          "label": "10+ units",
          "unit_price_ngn": 8800
        },
        {
          "min_units": 50,
          "label": "50+ units",
          "unit_price_ngn": 7500
        }
      ],
      "carton_units": 10
    },
    {
      "id": "AGR-002",
      "name": "Suprema Conditioning Feed",
      "short": "Finishing Ration · 25kg",
      "flagship": false,
      "price_ngn": 18500,
      "imported_avg_ngn": null,
      "unit_cost_ngn": 12400,
      "stock": 86,
      "unit": "bag",
      "visual": "bag-green",
      "description": "High-energy finishing ration of maize, soybean cake, wheat offal and Suprema premix. Builds firm, even muscle in the final 6–8 weeks before sale or show.",
      "benefits": [
        "16% crude protein",
        "Bypass fat for condition",
        "+180–220g daily gain"
      ],
      "wholesale": [
        {
          "min_units": 10,
          "label": "10+ units",
          "unit_price_ngn": 17000
        },
        {
          "min_units": 50,
          "label": "50+ units",
          "unit_price_ngn": 15800
        }
      ],
      "carton_units": 10
    },
    {
      "id": "AGR-003",
      "name": "Maternity & Ewe Nutrition Blend",
      "short": "Gestation Ration · 25kg",
      "flagship": false,
      "price_ngn": 21000,
      "imported_avg_ngn": null,
      "unit_cost_ngn": 14000,
      "stock": 54,
      "unit": "bag",
      "visual": "bag-ivory",
      "description": "Gestation and lactation blend with calcium, magnesium and protected protein. Supports foetal growth, easy lambing and rich colostrum for stronger newborns.",
      "benefits": [
        "Reduces pregnancy toxaemia risk",
        "Boosts colostrum quality",
        "Formulated with in-house vets"
      ],
      "wholesale": [
        {
          "min_units": 10,
          "label": "10+ units",
          "unit_price_ngn": 19300
        },
        {
          "min_units": 50,
          "label": "50+ units",
          "unit_price_ngn": 18000
        }
      ],
      "carton_units": 10
    },
    {
      "id": "AGR-004",
      "name": "Vet Deworming & Immunity Pack",
      "short": "10-Head Flock Pack",
      "flagship": false,
      "price_ngn": 12500,
      "imported_avg_ngn": null,
      "unit_cost_ngn": 7800,
      "stock": 132,
      "unit": "pack",
      "visual": "box",
      "description": "Vet-dosed flock kit: broad-spectrum dewormer, vitamin B-complex immunity booster, dosing syringe and a printed 90-day health calendar.",
      "benefits": [
        "Treats 10 head per pack",
        "Includes dosing chart",
        "Recommended every 90 days"
      ],
      "wholesale": [
        {
          "min_units": 10,
          "label": "10+ units",
          "unit_price_ngn": 11200
        },
        {
          "min_units": 50,
          "label": "50+ units",
          "unit_price_ngn": 10200
        }
      ],
      "carton_units": 10
    }
  ],
  "studs": [
    {
      "id": "STUD-GRT-01",
      "name": "Garut Champion Line",
      "origin": "West Java, Indonesia",
      "species": "Ram",
      "weight_kg": 75,
      "status": "quarantine",
      "status_label": "Arriving Soon — In Quarantine",
      "booking_type": "waitlist",
      "cta": "Join Semen Pre-Booking Waitlist",
      "straws_available": 0,
      "waitlist_count": 23,
      "eta": "Q1 2027",
      "image": "assets/img/stud-garut.jpg",
      "description": "Indonesia's legendary Garut fighting-ram bloodline: massive spiral horns, a dense 75kg muscular frame and a combat pedigree selected over generations. Semen will be collected on-site once quarantine clears.",
      "highlights": [
        "Massive spiral horns",
        "75kg muscular combat pedigree",
        "Imported via certified quarantine",
        "Limited first-collection allocation"
      ],
      "passport": {
        "sire": "Garut Champion (Ngadu Domba line)",
        "dam": "Garut elite ewe",
        "genetics": "Pure Garut · import certificate pending",
        "birth": "2023-09-10",
        "microchip": "360 098 000 117 201",
        "weights": [
          {
            "date": "2026-09-02",
            "kg": 68.0
          },
          {
            "date": "2026-10-02",
            "kg": 70.0
          },
          {
            "date": "2026-11-01",
            "kg": 72.1
          },
          {
            "date": "2026-12-01",
            "kg": 75
          }
        ],
        "vaccinations": [
          {
            "date": "2026-11-02",
            "treatment": "Import quarantine intake screening",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-11-16",
            "treatment": "Brucellosis & Bluetongue panel: negative",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-12-01",
            "treatment": "PPR + CDT vaccination",
            "by": "Dr. Emeka Nwosu, DVM"
          }
        ]
      }
    },
    {
      "id": "STUD-GEG-02",
      "name": "Suprema Giant Exotic Goat Sire",
      "origin": "On-Site · Suprema Lagos",
      "species": "Buck",
      "weight_kg": 96,
      "status": "banked",
      "status_label": "Semen Banked — {n} Straws Ready",
      "booking_type": "session",
      "cta": "Book In-House Vet AI Session",
      "straws_available": 18,
      "waitlist_count": 0,
      "eta": "Available now",
      "image": "assets/img/stud-goat-sire.jpg",
      "description": "Our rare oversized exotic buck. His kids grow faster and finish heavier than any local line, and his semen is collected, graded and cryo-banked on-site for in-house vet insemination.",
      "highlights": [
        "Rare oversized 96kg frame",
        "Kids average +210g/day growth",
        "Semen motility graded 82%",
        "In-house vet insemination only"
      ],
      "passport": {
        "sire": "Imported exotic sire",
        "dam": "Suprema elite doe",
        "genetics": "Exotic sire line · semen banked & graded",
        "birth": "2022-10-05",
        "microchip": "985 141 000 200 002",
        "weights": [
          {
            "date": "2026-09-02",
            "kg": 90.9
          },
          {
            "date": "2026-10-02",
            "kg": 92.3
          },
          {
            "date": "2026-11-01",
            "kg": 94.1
          },
          {
            "date": "2026-12-01",
            "kg": 96
          }
        ],
        "vaccinations": [
          {
            "date": "2026-06-04",
            "treatment": "PPR + CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-10-12",
            "treatment": "Semen quality test: motility 82%",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-11-28",
            "treatment": "Annual breeding soundness exam",
            "by": "Dr. Emeka Nwosu, DVM"
          }
        ]
      }
    }
  ],
  "maternity": [
    {
      "id": "MAT-01",
      "tag_id": "SUP-F112",
      "breed": "Balami Ewe",
      "stage_index": 0,
      "stage": "Pregnant - Indoor Ward",
      "milestone_label": "Due",
      "milestone_date": "2026-12-22",
      "ward": "Indoor Ward · Bay M1",
      "notes": "Twin scan confirmed (day 45)",
      "history": [
        {
          "stage": "Pregnant - Indoor Ward",
          "offset_minutes": 4320
        }
      ],
      "passport": {
        "sire": "SUP-S03 · Balami Titan (AI)",
        "dam": "Suprema foundation flock",
        "genetics": "Mated by controlled AI: SUP-S03 · Balami Titan",
        "birth": "2023-03-10",
        "microchip": "985 141 000 3112 01",
        "weights": [
          {
            "date": "2026-09-02",
            "kg": 52.5
          },
          {
            "date": "2026-10-02",
            "kg": 54.1
          },
          {
            "date": "2026-11-01",
            "kg": 56.3
          },
          {
            "date": "2026-12-01",
            "kg": 58
          }
        ],
        "vaccinations": [
          {
            "date": "2026-09-15",
            "treatment": "Pre-mating CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-10-30",
            "treatment": "Pregnancy scan (ultrasound, day 45)",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-11-20",
            "treatment": "Pre-lambing selenium + vitamin E",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      }
    },
    {
      "id": "MAT-02",
      "tag_id": "SUP-F118",
      "breed": "Uda Ewe",
      "stage_index": 0,
      "stage": "Pregnant - Indoor Ward",
      "milestone_label": "Due",
      "milestone_date": "2027-01-05",
      "ward": "Indoor Ward · Bay M2",
      "notes": "Single lamb · strong heartbeat",
      "history": [
        {
          "stage": "Pregnant - Indoor Ward",
          "offset_minutes": 4320
        }
      ],
      "passport": {
        "sire": "SUP-S07 · Uda Sokoto Line (AI)",
        "dam": "Suprema foundation flock",
        "genetics": "Mated by controlled AI: SUP-S07 · Uda Sokoto Line",
        "birth": "2023-03-10",
        "microchip": "985 141 000 3118 02",
        "weights": [
          {
            "date": "2026-09-02",
            "kg": 52.5
          },
          {
            "date": "2026-10-02",
            "kg": 54.1
          },
          {
            "date": "2026-11-01",
            "kg": 56.3
          },
          {
            "date": "2026-12-01",
            "kg": 58
          }
        ],
        "vaccinations": [
          {
            "date": "2026-09-15",
            "treatment": "Pre-mating CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-10-30",
            "treatment": "Pregnancy scan (ultrasound, day 45)",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-11-20",
            "treatment": "Pre-lambing selenium + vitamin E",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      }
    },
    {
      "id": "MAT-03",
      "tag_id": "SUP-F097",
      "breed": "Yankasa Ewe",
      "stage_index": 1,
      "stage": "New Mother + Kid - Week 2",
      "milestone_label": "Lambed",
      "milestone_date": "2026-11-27",
      "ward": "Nursery · Bay N1",
      "notes": "Twins nursing well · 3.4kg & 3.1kg",
      "history": [
        {
          "stage": "New Mother + Kid - Week 2",
          "offset_minutes": 5760
        }
      ],
      "passport": {
        "sire": "SUP-S11 · Yankasa Kano Line (AI)",
        "dam": "Suprema foundation flock",
        "genetics": "Mated by controlled AI: SUP-S11 · Yankasa Kano Line",
        "birth": "2023-04-11",
        "microchip": "985 141 000 3097 03",
        "weights": [
          {
            "date": "2026-09-02",
            "kg": 54.5
          },
          {
            "date": "2026-10-02",
            "kg": 56.1
          },
          {
            "date": "2026-11-01",
            "kg": 58.3
          },
          {
            "date": "2026-12-01",
            "kg": 60
          }
        ],
        "vaccinations": [
          {
            "date": "2026-09-15",
            "treatment": "Pre-mating CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-10-30",
            "treatment": "Pregnancy scan (ultrasound, day 45)",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-11-20",
            "treatment": "Pre-lambing selenium + vitamin E",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      }
    },
    {
      "id": "MAT-04",
      "tag_id": "SUP-F131",
      "breed": "Giant Exotic Doe",
      "stage_index": 1,
      "stage": "New Mother + Kid - Week 2",
      "milestone_label": "Kidded",
      "milestone_date": "2026-11-29",
      "ward": "Nursery · Bay N2",
      "notes": "Triplets · colostrum confirmed",
      "history": [
        {
          "stage": "New Mother + Kid - Week 2",
          "offset_minutes": 5760
        }
      ],
      "passport": {
        "sire": "STUD-GEG-02 · Giant Exotic Sire (AI)",
        "dam": "Suprema foundation flock",
        "genetics": "Mated by controlled AI: STUD-GEG-02 · Giant Exotic Sire",
        "birth": "2023-04-11",
        "microchip": "985 141 000 3131 04",
        "weights": [
          {
            "date": "2026-09-02",
            "kg": 54.5
          },
          {
            "date": "2026-10-02",
            "kg": 56.1
          },
          {
            "date": "2026-11-01",
            "kg": 58.3
          },
          {
            "date": "2026-12-01",
            "kg": 60
          }
        ],
        "vaccinations": [
          {
            "date": "2026-09-15",
            "treatment": "Pre-mating CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-10-30",
            "treatment": "Pregnancy scan (ultrasound, day 45)",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-11-20",
            "treatment": "Pre-kidding selenium + vitamin E",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      }
    },
    {
      "id": "MAT-05",
      "tag_id": "SUP-F086",
      "breed": "Balami Ewe",
      "stage_index": 2,
      "stage": "Ready for Outdoor Pen",
      "milestone_label": "Lambed",
      "milestone_date": "2026-11-08",
      "ward": "Nursery · Bay N3",
      "notes": "Lamb weaning on creep feed",
      "history": [
        {
          "stage": "Ready for Outdoor Pen",
          "offset_minutes": 7200
        }
      ],
      "passport": {
        "sire": "SUP-S03 · Balami Titan (AI)",
        "dam": "Suprema foundation flock",
        "genetics": "Mated by controlled AI: SUP-S03 · Balami Titan",
        "birth": "2023-05-12",
        "microchip": "985 141 000 3086 05",
        "weights": [
          {
            "date": "2026-09-02",
            "kg": 56.2
          },
          {
            "date": "2026-10-02",
            "kg": 57.9
          },
          {
            "date": "2026-11-01",
            "kg": 60.2
          },
          {
            "date": "2026-12-01",
            "kg": 62
          }
        ],
        "vaccinations": [
          {
            "date": "2026-09-15",
            "treatment": "Pre-mating CDT booster",
            "by": "Dr. Tolu Bankole, DVM"
          },
          {
            "date": "2026-10-30",
            "treatment": "Pregnancy scan (ultrasound, day 45)",
            "by": "Dr. Emeka Nwosu, DVM"
          },
          {
            "date": "2026-11-20",
            "treatment": "Pre-lambing selenium + vitamin E",
            "by": "Dr. Tolu Bankole, DVM"
          }
        ]
      }
    }
  ],
  "staff_roles": [
    {
      "id": "cashier",
      "role": "Cashier",
      "holder": "Blessing Adeyemi",
      "scope": "Front desk · POS",
      "permissions": {
        "pos": true,
        "stock": false,
        "pricing": false,
        "dispatch": false,
        "finance": false,
        "staff": false
      }
    },
    {
      "id": "inventory",
      "role": "Inventory Manager",
      "holder": "Ibrahim Danladi",
      "scope": "Feed store & pens",
      "permissions": {
        "pos": false,
        "stock": true,
        "pricing": false,
        "dispatch": true,
        "finance": false,
        "staff": false
      }
    },
    {
      "id": "accountant",
      "role": "Accountant",
      "holder": "Chiamaka Obi",
      "scope": "Ledger & reporting",
      "permissions": {
        "pos": false,
        "stock": false,
        "pricing": true,
        "dispatch": false,
        "finance": true,
        "staff": false
      }
    },
    {
      "id": "gm",
      "role": "General Manager",
      "holder": "Executive Office",
      "scope": "Full oversight",
      "permissions": {
        "pos": true,
        "stock": true,
        "pricing": true,
        "dispatch": true,
        "finance": true,
        "staff": true
      }
    }
  ],
  "orders": [
    {
      "ref": "ORD-1001",
      "item_type": "animal",
      "item_id": "SUP-008",
      "item_name": "Balami Celebration Ram",
      "quantity": 1,
      "unit_price_ngn": 360000,
      "fulfillment": "live",
      "processing_fee_ngn": 0,
      "delivery_zone": "lekki",
      "delivery_fee_ngn": 8000,
      "delivery_slot": "8:00 AM – 10:00 AM",
      "customer_name": "Mrs. Kemi Adeyemi",
      "customer_phone": "0803 555 0142",
      "customer_address": "14 Admiralty Way, Lekki Phase 1",
      "notes": "Gate code 2210",
      "channel": "Storefront",
      "total_ngn": 368000,
      "status": "Completed",
      "offset_minutes": 4180
    },
    {
      "ref": "ORD-1002",
      "item_type": "agro",
      "item_id": "AGR-001",
      "item_name": "Suprema Multivitamin Salt Lick",
      "quantity": 6,
      "unit_price_ngn": 10000,
      "fulfillment": null,
      "processing_fee_ngn": 0,
      "delivery_zone": "collect",
      "delivery_fee_ngn": 0,
      "delivery_slot": "10:00 AM – 12:00 PM",
      "customer_name": "Musa Bello Farms",
      "customer_phone": "0806 555 0177",
      "customer_address": "Collected at front desk",
      "notes": "",
      "channel": "Front Desk POS",
      "total_ngn": 60000,
      "status": "Completed",
      "offset_minutes": 2890
    },
    {
      "ref": "ORD-1003",
      "item_type": "animal",
      "item_id": "SUP-021",
      "item_name": "Uda Classic Ram",
      "quantity": 1,
      "unit_price_ngn": 285000,
      "fulfillment": "processed",
      "processing_fee_ngn": 15000,
      "delivery_zone": "vi",
      "delivery_fee_ngn": 7000,
      "delivery_slot": "2:00 PM – 4:00 PM",
      "customer_name": "Tunde Okafor",
      "customer_phone": "0812 555 0199",
      "customer_address": "3 Bourdillon Road, Ikoyi",
      "notes": "Cut into 8 family portions",
      "channel": "Storefront",
      "total_ngn": 307000,
      "status": "Dispatched",
      "offset_minutes": 1210
    },
    {
      "ref": "ORD-1004",
      "item_type": "agro",
      "item_id": "AGR-002",
      "item_name": "Suprema Conditioning Feed",
      "quantity": 4,
      "unit_price_ngn": 18500,
      "fulfillment": null,
      "processing_fee_ngn": 0,
      "delivery_zone": "ikeja",
      "delivery_fee_ngn": 6000,
      "delivery_slot": "10:00 AM – 12:00 PM",
      "customer_name": "GreenPasture Smallholders",
      "customer_phone": "0909 555 0123",
      "customer_address": "22 Oba Akran Avenue, Ikeja",
      "notes": "",
      "channel": "Storefront",
      "total_ngn": 80000,
      "status": "Pending",
      "offset_minutes": 365
    },
    {
      "ref": "ORD-1005",
      "item_type": "animal",
      "item_id": "SUP-035",
      "item_name": "Yankasa Naming-Day Ram",
      "quantity": 1,
      "unit_price_ngn": 205000,
      "fulfillment": "live",
      "processing_fee_ngn": 0,
      "delivery_zone": "collect",
      "delivery_fee_ngn": 0,
      "delivery_slot": "8:00 AM – 10:00 AM",
      "customer_name": "Ifeoma Chukwu",
      "customer_phone": "0705 555 0156",
      "customer_address": "Collecting at Suprema front desk",
      "notes": "",
      "channel": "Reception Kiosk",
      "total_ngn": 205000,
      "status": "Pending",
      "offset_minutes": 118
    }
  ],
  "group_buys": [
    {
      "code": "SUP-7K2Q",
      "animal_id": "SUP-011",
      "animal_name": "Balami Family Ram",
      "shares": 4,
      "total_ngn": 350000,
      "per_person_ngn": 87500,
      "meat_share_kg": 8.4,
      "participants": [
        {
          "name": "Damilola Ojo",
          "address": "Ajose Adeogun St, Victoria Island",
          "gift_note": ""
        },
        {
          "name": "Segun Ojo",
          "address": "Allen Avenue, Ikeja",
          "gift_note": "Compliments from Damilola"
        },
        {
          "name": "Aunty Bisi",
          "address": "Bode Thomas St, Surulere",
          "gift_note": "Compliments from the Ojo family"
        },
        {
          "name": "Pastor & Mrs. Ade",
          "address": "Chevron Drive, Lekki",
          "gift_note": "Season's greetings from Segun"
        }
      ],
      "status": "Dispatched",
      "offset_minutes": 1680
    }
  ],
  "ai_bookings": [
    {
      "ref": "AIB-2041",
      "stud_id": "STUD-GEG-02",
      "stud_name": "Suprema Giant Exotic Goat Sire",
      "booking_type": "session",
      "breeder_name": "Ogun Valley Goat Farm",
      "phone": "0816 555 0134",
      "female_count": 6,
      "preferred_date_offset_days": 5,
      "farm_location": "Abeokuta, Ogun State",
      "notes": "Does synchronised on day 0",
      "status": "Confirmed",
      "offset_minutes": 2300
    },
    {
      "ref": "AIB-2042",
      "stud_id": "STUD-GRT-01",
      "stud_name": "Garut Champion Line",
      "booking_type": "waitlist",
      "breeder_name": "Kano Ram Breeders Collective",
      "phone": "0803 555 0188",
      "female_count": 12,
      "preferred_date_offset_days": 60,
      "farm_location": "Kano",
      "notes": "Interested in first collection",
      "status": "Pending",
      "offset_minutes": 540
    }
  ],
  "wholesale": [
    {
      "ref": "WHL-3107",
      "business_name": "Ikorodu Agro Cooperative",
      "contact_name": "Mr. Wale Adebanjo",
      "phone": "0802 555 0165",
      "email": "",
      "delivery_zone": "ikorodu",
      "frequency": "Monthly",
      "lines": [
        {
          "product_id": "AGR-001",
          "name": "Suprema Multivitamin Salt Lick",
          "units": 50,
          "unit_price_ngn": 7500,
          "line_total_ngn": 375000
        }
      ],
      "est_monthly_ngn": 384000,
      "notes": "Supply for 14 member farms",
      "status": "Contacted",
      "offset_minutes": 3020,
      "items_total_ngn": 375000,
      "delivery_fee_ngn": 9000
    }
  ],
  "stock_movements": [
    {
      "product_id": "AGR-001",
      "delta": 120,
      "reason": "Production batch SL-2611 received",
      "offset_minutes": 7200
    },
    {
      "product_id": "AGR-001",
      "delta": -6,
      "reason": "Retail sale · ORD-1002",
      "offset_minutes": 2890
    },
    {
      "product_id": "AGR-002",
      "delta": -4,
      "reason": "Retail sale · ORD-1004",
      "offset_minutes": 365
    },
    {
      "product_id": "AGR-004",
      "delta": -3,
      "reason": "Front desk sale · cash",
      "offset_minutes": 200
    }
  ]
};
