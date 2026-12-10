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
    "tagline": "Genetics • Livestock • Sports",
    "city": "Lagos, Nigeria",
    "seed_version": "2026.12.13",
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
        "fee_ngn": 8000,
        "legacy": true
      },
      {
        "id": "vi",
        "name": "Victoria Island / Ikoyi",
        "fee_ngn": 7000,
        "legacy": true
      },
      {
        "id": "ikeja",
        "name": "Ikeja / GRA / Maryland",
        "fee_ngn": 6000,
        "legacy": true
      },
      {
        "id": "surulere",
        "name": "Surulere / Yaba / Ebute-Metta",
        "fee_ngn": 6000,
        "legacy": true
      },
      {
        "id": "festac",
        "name": "Festac / Amuwo-Odofin",
        "fee_ngn": 9000,
        "legacy": true
      },
      {
        "id": "ikorodu",
        "name": "Ikorodu / Ketu / Ojota",
        "fee_ngn": 9000,
        "legacy": true
      },
      {
        "id": "epe",
        "name": "Epe / Ibeju-Lekki",
        "fee_ngn": 12000,
        "legacy": true
      },
      {
        "id": "lga-agege",
        "name": "Agege LGA",
        "lga": "Agege",
        "tier": "outer",
        "fee_ngn": 9000
      },
      {
        "id": "lga-ajeromi-ifelodun",
        "name": "Ajeromi-Ifelodun LGA",
        "lga": "Ajeromi-Ifelodun",
        "tier": "outer",
        "fee_ngn": 9000
      },
      {
        "id": "lga-alimosho",
        "name": "Alimosho LGA",
        "lga": "Alimosho",
        "tier": "outer",
        "fee_ngn": 9000
      },
      {
        "id": "lga-amuwo-odofin",
        "name": "Amuwo-Odofin LGA",
        "lga": "Amuwo-Odofin",
        "tier": "outer",
        "fee_ngn": 9000
      },
      {
        "id": "lga-apapa",
        "name": "Apapa LGA",
        "lga": "Apapa",
        "tier": "island",
        "fee_ngn": 7000
      },
      {
        "id": "lga-badagry",
        "name": "Badagry LGA",
        "lga": "Badagry",
        "tier": "far",
        "fee_ngn": 12000
      },
      {
        "id": "lga-epe",
        "name": "Epe LGA",
        "lga": "Epe",
        "tier": "far",
        "fee_ngn": 12000
      },
      {
        "id": "lga-eti-osa",
        "name": "Eti-Osa LGA",
        "lga": "Eti-Osa",
        "tier": "lekki",
        "fee_ngn": 8000
      },
      {
        "id": "lga-ibeju-lekki",
        "name": "Ibeju-Lekki LGA",
        "lga": "Ibeju-Lekki",
        "tier": "far",
        "fee_ngn": 12000
      },
      {
        "id": "lga-ifako-ijaiye",
        "name": "Ifako-Ijaiye LGA",
        "lga": "Ifako-Ijaiye",
        "tier": "outer",
        "fee_ngn": 9000
      },
      {
        "id": "lga-ikeja",
        "name": "Ikeja LGA",
        "lga": "Ikeja",
        "tier": "central",
        "fee_ngn": 6000
      },
      {
        "id": "lga-ikorodu",
        "name": "Ikorodu LGA",
        "lga": "Ikorodu",
        "tier": "outer",
        "fee_ngn": 9000
      },
      {
        "id": "lga-kosofe",
        "name": "Kosofe LGA",
        "lga": "Kosofe",
        "tier": "central",
        "fee_ngn": 6000
      },
      {
        "id": "lga-lagos-island",
        "name": "Lagos Island LGA",
        "lga": "Lagos Island",
        "tier": "island",
        "fee_ngn": 7000
      },
      {
        "id": "lga-lagos-mainland",
        "name": "Lagos Mainland LGA",
        "lga": "Lagos Mainland",
        "tier": "central",
        "fee_ngn": 6000
      },
      {
        "id": "lga-mushin",
        "name": "Mushin LGA",
        "lga": "Mushin",
        "tier": "central",
        "fee_ngn": 6000
      },
      {
        "id": "lga-ojo",
        "name": "Ojo LGA",
        "lga": "Ojo",
        "tier": "outer",
        "fee_ngn": 9000
      },
      {
        "id": "lga-oshodi-isolo",
        "name": "Oshodi-Isolo LGA",
        "lga": "Oshodi-Isolo",
        "tier": "central",
        "fee_ngn": 6000
      },
      {
        "id": "lga-shomolu",
        "name": "Shomolu LGA",
        "lga": "Shomolu",
        "tier": "central",
        "fee_ngn": 6000
      },
      {
        "id": "lga-surulere",
        "name": "Surulere LGA",
        "lga": "Surulere",
        "tier": "central",
        "fee_ngn": 6000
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
      ],
      "raise_plans": [
        "Pending",
        "Active",
        "Completed"
      ],
      "sport_bookings": [
        "Pending",
        "Confirmed",
        "Completed"
      ],
      "challenges": [
        "Pending",
        "Accepted",
        "Scheduled"
      ],
      "hospitality": [
        "Pending",
        "Confirmed",
        "Checked-in"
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
          "weight_kg": 64,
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
          "weight_kg": 71,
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
        "files": "video/barn-tour.mp4, barn-tour.jpg",
        "title": "Indoor pens 360° camera clip",
        "author": "Clip supplied for this demo",
        "license": "Rights to be confirmed before launch",
        "source": ""
      },
      {
        "files": "sup-014.jpg, sup-014-face.jpg, spin/SUP-014",
        "title": "Balami ram 360° preview",
        "author": "AI-generated preview video (Google Gemini), frames by Suprema",
        "license": "AI preview · replace with on-site footage",
        "source": ""
      },
      {
        "files": "sup-029.jpg, sup-029-face.jpg, spin/SUP-029",
        "title": "Uda ram 360° preview",
        "author": "AI-generated preview video (Google Gemini), frames by Suprema",
        "license": "AI preview · replace with on-site footage",
        "source": ""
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
    ],
    "volume_tiers": [
      {
        "min_units": 1,
        "pct": 0,
        "range": "1–4",
        "label": "Base price"
      },
      {
        "min_units": 5,
        "pct": 5,
        "range": "5–9",
        "label": "5% off"
      },
      {
        "min_units": 10,
        "pct": 12,
        "range": "10–49",
        "label": "Wholesale 12% off"
      },
      {
        "min_units": 50,
        "pct": 20,
        "range": "50+",
        "label": "Bulk 20% off"
      }
    ],
    "pricing_modes": [
      {
        "id": "retail",
        "label": "Retail",
        "range": "1–9",
        "min_units": 1
      },
      {
        "id": "wholesale",
        "label": "Wholesale",
        "range": "10–49",
        "min_units": 10
      },
      {
        "id": "bulk",
        "label": "Bulk",
        "range": "50+",
        "min_units": 50
      }
    ],
    "wholesale_frequencies": [
      "One-off",
      "Weekly",
      "Bi-weekly",
      "Monthly"
    ],
    "reserve_hold": {
      "min_days": 1,
      "max_days": 50,
      "deposit_pct": 20,
      "occasions": [
        {
          "label": "Christmas",
          "date": "2026-12-25"
        },
        {
          "label": "New Year",
          "date": "2027-01-01"
        },
        {
          "label": "Valentine's Day",
          "date": "2027-02-14"
        },
        {
          "label": "Eid al-Fitr (Sallah, est.)",
          "date": "2027-03-10"
        },
        {
          "label": "Easter",
          "date": "2027-03-28"
        }
      ]
    },
    "raise_program": {
      "timelines": [
        6,
        12,
        18,
        24
      ],
      "starters": [
        {
          "id": "RS-BAL",
          "name": "Young Balami Ram",
          "breed": "Balami",
          "weight_kg": 22,
          "age_months": 4,
          "price_ngn": 120000,
          "gain_kg_month": 3.6,
          "mature_kg": 98,
          "image": "assets/img/sup-063.jpg",
          "kind": "ram",
          "blurb": "Big-framed Sahel breed. Grows into a show-size festival ram."
        },
        {
          "id": "RS-UDA",
          "name": "Young Uda Ram",
          "breed": "Uda",
          "weight_kg": 18,
          "age_months": 3,
          "price_ngn": 95000,
          "gain_kg_month": 3.1,
          "mature_kg": 85,
          "image": "assets/img/sup-029.jpg",
          "kind": "ram",
          "blurb": "The classic two-tone ram. Hardy, calm and fast-growing."
        },
        {
          "id": "RS-GOAT",
          "name": "Young Exotic Goat",
          "breed": "Suprema Exotic Cross",
          "weight_kg": 20,
          "age_months": 4,
          "price_ngn": 110000,
          "gain_kg_month": 3.3,
          "mature_kg": 92,
          "image": "assets/img/sup-052.jpg",
          "kind": "goat",
          "blurb": "Rare giant cross. Heavy meat yield and a striking coat."
        }
      ],
      "plans": [
        {
          "id": "standard",
          "name": "Standard Care",
          "monthly_ngn": 15000,
          "gain_boost": 1,
          "includes": [
            "Daily feeding",
            "Clean, sheltered pen",
            "Monthly vet checks"
          ]
        },
        {
          "id": "champion",
          "name": "Champion Care",
          "monthly_ngn": 28000,
          "gain_boost": 1.15,
          "includes": [
            "Premium conditioning ration",
            "Suprema salt licks",
            "Monthly weight & photo updates"
          ]
        }
      ]
    },
    "sports": {
      "weight_classes": [
        {
          "id": "light",
          "label": "Lightweight",
          "range": "45–55kg",
          "min_kg": 45,
          "max_kg": 55
        },
        {
          "id": "middle",
          "label": "Middleweight",
          "range": "56–68kg",
          "min_kg": 56,
          "max_kg": 68
        },
        {
          "id": "heavy",
          "label": "Heavyweight",
          "range": "69kg+",
          "min_kg": 69,
          "max_kg": 150
        }
      ],
      "events": [
        {
          "id": "EVT-01",
          "name": "Lagos Christmas Ram Classic",
          "date_offset_days": 16,
          "venue": "Suprema Arena Pit · Oworonshoki",
          "entry_fee_ngn": 25000,
          "classes": {
            "light": {
              "capacity": 12,
              "taken": 9
            },
            "middle": {
              "capacity": 12,
              "taken": 7
            },
            "heavy": {
              "capacity": 8,
              "taken": 6
            }
          },
          "seats": {
            "standard": {
              "capacity": 400,
              "sold": 286
            },
            "ringside": {
              "capacity": 60,
              "sold": 45
            }
          }
        },
        {
          "id": "EVT-02",
          "name": "New Year Champions Clash",
          "date_offset_days": 30,
          "venue": "Suprema Arena Pit · Oworonshoki",
          "entry_fee_ngn": 30000,
          "classes": {
            "light": {
              "capacity": 12,
              "taken": 5
            },
            "middle": {
              "capacity": 12,
              "taken": 6
            },
            "heavy": {
              "capacity": 8,
              "taken": 3
            }
          },
          "seats": {
            "standard": {
              "capacity": 400,
              "sold": 118
            },
            "ringside": {
              "capacity": 60,
              "sold": 21
            }
          }
        },
        {
          "id": "EVT-03",
          "name": "West Africa Invitational · Ghana, Benin & Togo",
          "date_offset_days": 45,
          "venue": "Suprema Arena Pit · Oworonshoki",
          "entry_fee_ngn": 50000,
          "classes": {
            "light": {
              "capacity": 16,
              "taken": 4
            },
            "middle": {
              "capacity": 16,
              "taken": 7
            },
            "heavy": {
              "capacity": 12,
              "taken": 9
            }
          },
          "seats": {
            "standard": {
              "capacity": 600,
              "sold": 92
            },
            "ringside": {
              "capacity": 80,
              "sold": 30
            }
          }
        }
      ],
      "seat_tiers": [
        {
          "id": "standard",
          "label": "Standard stand",
          "price_ngn": 5000
        },
        {
          "id": "ringside",
          "label": "Ringside",
          "price_ngn": 15000
        }
      ],
      "contenders": [
        {
          "id": "CT-01",
          "rank": 1,
          "name": "Ajanaku",
          "owner": "Oba's Stable · Alhaji Kareem",
          "origin": "Lagos",
          "class": "heavy",
          "weight_kg": 78,
          "wins": 14,
          "losses": 1,
          "image": "assets/img/stud-garut.jpg",
          "streak": "W6"
        },
        {
          "id": "CT-02",
          "rank": 2,
          "name": "Black Mamba",
          "owner": "Nii Armah Stables",
          "origin": "Accra (Ghana)",
          "class": "middle",
          "weight_kg": 66,
          "wins": 11,
          "losses": 2,
          "image": "assets/img/sup-029-face.jpg",
          "streak": "W4"
        },
        {
          "id": "CT-03",
          "rank": 3,
          "name": "Dahomey Thunder",
          "owner": "Écurie Houénou",
          "origin": "Cotonou (Benin)",
          "class": "middle",
          "weight_kg": 64,
          "wins": 9,
          "losses": 3,
          "image": "assets/img/sup-063-face.jpg",
          "streak": "W2"
        },
        {
          "id": "CT-04",
          "rank": 4,
          "name": "Lomé Lightning",
          "owner": "Ferme Agbodjan",
          "origin": "Lomé (Togo)",
          "class": "light",
          "weight_kg": 53,
          "wins": 8,
          "losses": 2,
          "image": "assets/img/sup-041-face.jpg",
          "streak": "W3"
        }
      ],
      "countries": [
        "Nigeria",
        "Ghana",
        "Benin Republic",
        "Togo"
      ],
      "hospitality_services": [
        {
          "id": "stabling",
          "label": "Secure Animal Stabling",
          "unit": "ram",
          "price_ngn": 15000,
          "icon": "warehouse",
          "detail": "Private locked stall, CCTV and fresh bedding"
        },
        {
          "id": "feeding",
          "label": "Custom Feeding Plan",
          "unit": "ram",
          "price_ngn": 6000,
          "icon": "wheat",
          "detail": "Your ration or ours, weighed and logged"
        },
        {
          "id": "vet",
          "label": "24/7 Vet Welfare Checks",
          "unit": "ram",
          "price_ngn": 8000,
          "icon": "stethoscope",
          "detail": "Arrival screen plus round-the-clock vet on call"
        },
        {
          "id": "gym",
          "label": "Treadmill Gym Access",
          "unit": "ram",
          "price_ngn": 10000,
          "icon": "dumbbell",
          "detail": "Daily conditioning slot on our custom treadmills"
        },
        {
          "id": "lodging",
          "label": "Handler Accommodation",
          "unit": "handler",
          "price_ngn": 25000,
          "icon": "bed-double",
          "detail": "Clean rooms with breakfast, minutes from the arena"
        }
      ],
      "gym_sessions": [
        {
          "id": "treadmill",
          "label": "Treadmill Conditioning · 45 min",
          "price_ngn": 12000
        },
        {
          "id": "strength",
          "label": "Strength & Sparring Drills · 30 min",
          "price_ngn": 15000
        },
        {
          "id": "recovery",
          "label": "Recovery Walk & Hoof Check · 30 min",
          "price_ngn": 8000
        }
      ],
      "gym_slots": [
        "7:00 AM",
        "9:00 AM",
        "4:00 PM",
        "6:00 PM"
      ]
    },
    "command_roles": [
      {
        "id": "owner",
        "label": "Owner",
        "holder": "Folarin",
        "title": "Founder & Owner",
        "initials": "FO",
        "reports_to": [],
        "reads": [
          "manager",
          "supervisor",
          "receptionist",
          "geneticist",
          "farm_worker"
        ],
        "report_name": ""
      },
      {
        "id": "manager",
        "label": "Manager",
        "holder": "Mrs. Bisola Akande",
        "title": "General Manager",
        "initials": "BA",
        "reports_to": [
          "owner"
        ],
        "reads": [
          "supervisor",
          "receptionist",
          "geneticist",
          "farm_worker"
        ],
        "report_name": "Manager Summary Report"
      },
      {
        "id": "supervisor",
        "label": "Supervisor",
        "holder": "Mr. Emeka Nwankwo",
        "title": "Farm & Operations Supervisor",
        "initials": "EN",
        "reports_to": [
          "manager",
          "owner"
        ],
        "reads": [
          "receptionist",
          "geneticist",
          "farm_worker"
        ],
        "report_name": "Supervisor Daily Report"
      },
      {
        "id": "receptionist",
        "label": "Receptionist",
        "holder": "Blessing Okoro",
        "title": "Front Desk & Kiosk",
        "initials": "BO",
        "reports_to": [
          "supervisor"
        ],
        "reads": [],
        "report_name": "End-of-Day Desk Report"
      },
      {
        "id": "geneticist",
        "label": "Geneticist",
        "holder": "Dr. Amina Sule",
        "title": "Geneticist & AI Vet Lead",
        "initials": "AS",
        "reports_to": [
          "supervisor",
          "owner"
        ],
        "reads": [],
        "report_name": "Breeding & Vet Report"
      },
      {
        "id": "farm_worker",
        "label": "Farm Worker",
        "holder": "Musa Ibrahim",
        "title": "Pens & Feeding Crew",
        "initials": "MI",
        "reports_to": [
          "supervisor"
        ],
        "reads": [],
        "report_name": "Shift Summary Report"
      }
    ],
    "report_options": {
      "shifts": [
        "Morning shift (6am–2pm)",
        "Afternoon shift (2pm–10pm)",
        "Night shift",
        "Full day"
      ],
      "flags": [
        "On track",
        "Needs attention",
        "Urgent"
      ]
    },
    "farm_tasks": [
      {
        "id": "feed-am",
        "group": "Feeding",
        "label": "Morning ration · Pens A–D",
        "time": "06:30"
      },
      {
        "id": "water",
        "group": "Feeding",
        "label": "Refill water troughs · all pens",
        "time": "09:00"
      },
      {
        "id": "feed-pm",
        "group": "Feeding",
        "label": "Evening ration · Pens A–D",
        "time": "16:30"
      },
      {
        "id": "salt-a",
        "group": "Salt-lick replenishment",
        "label": "New salt-lick block · Pen A (Show Row)",
        "stock_product": "AGR-001"
      },
      {
        "id": "salt-b",
        "group": "Salt-lick replenishment",
        "label": "New salt-lick block · Pen B",
        "stock_product": "AGR-001"
      },
      {
        "id": "salt-m",
        "group": "Salt-lick replenishment",
        "label": "New salt-lick block · Maternity Ward",
        "stock_product": "AGR-001"
      },
      {
        "id": "clean-a",
        "group": "Pen cleaning",
        "label": "Muck out & fresh bedding · Pen A"
      },
      {
        "id": "clean-n",
        "group": "Pen cleaning",
        "label": "Disinfect nursery bays N1–N3"
      },
      {
        "id": "clean-t",
        "group": "Pen cleaning",
        "label": "Hose down treadmill bays 1 & 2"
      }
    ],
    "weight_log_animals": [
      "SUP-014",
      "SUP-029",
      "SUP-041",
      "SUP-052",
      "SUP-063",
      "SUP-077"
    ],
    "loyalty_tiers": [
      {
        "id": "vip_gold",
        "label": "VIP Gold",
        "min_ngn": 500000
      },
      {
        "id": "loyal_silver",
        "label": "Loyal Silver",
        "min_ngn": 200000
      },
      {
        "id": "new",
        "label": "New",
        "min_ngn": 0
      }
    ],
    "campaign_audiences": [
      {
        "id": "vip_gold",
        "label": "VIP Gold customers"
      },
      {
        "id": "all",
        "label": "All customers"
      },
      {
        "id": "raise_subscribers",
        "label": "Buy & Raise subscribers"
      }
    ],
    "social": {
      "arms": [
        {
          "id": "store",
          "name": "Suprema Store",
          "sub": "Livestock · Agro-Store · Genetics",
          "handle": "@SupremaLivestockNG",
          "links": [
            {
              "platform": "instagram",
              "label": "Instagram",
              "url": "https://www.instagram.com/SupremaLivestockNG"
            },
            {
              "platform": "tiktok",
              "label": "TikTok",
              "url": "https://www.tiktok.com/@SupremaLivestockNG"
            },
            {
              "platform": "youtube",
              "label": "YouTube",
              "url": "https://www.youtube.com/@SupremaLivestockNG"
            },
            {
              "platform": "whatsapp",
              "label": "WhatsApp",
              "url": "https://wa.me/?text=Hello%20Suprema%2C%20I%27d%20like%20to%20order"
            }
          ]
        },
        {
          "id": "sports",
          "name": "Suprema Sports & Arena",
          "sub": "Ram fighting · Training · Events",
          "handle": "@SupremaSportsArena",
          "links": [
            {
              "platform": "instagram",
              "label": "Instagram",
              "url": "https://www.instagram.com/SupremaSportsArena"
            },
            {
              "platform": "tiktok",
              "label": "TikTok",
              "url": "https://www.tiktok.com/@SupremaSportsArena"
            },
            {
              "platform": "youtube",
              "label": "YouTube",
              "url": "https://www.youtube.com/@SupremaSportsArena"
            },
            {
              "platform": "x",
              "label": "X",
              "url": "https://x.com/SupremaSportsArena"
            }
          ]
        }
      ],
      "posts": [
        {
          "image": "assets/img/hero-flock.jpg",
          "platform": "Instagram Reel",
          "arm": "store",
          "caption": "Morning at the farm: clean pens, calm rams.",
          "views": "48.2K",
          "duration": "0:32"
        },
        {
          "image": "assets/img/stud-garut.jpg",
          "platform": "TikTok",
          "arm": "sports",
          "caption": "Garut champion line: horn power in slow motion.",
          "views": "126K",
          "duration": "0:21"
        },
        {
          "image": "assets/img/cam-bay1.jpg",
          "platform": "YouTube",
          "arm": "sports",
          "caption": "Treadmill Bay 1: Kabiyesi's 35-minute session.",
          "views": "9.8K",
          "duration": "12:04"
        },
        {
          "image": "assets/img/sup-052.jpg",
          "platform": "Instagram",
          "arm": "store",
          "caption": "Weighed in front of you: our 74kg Giant Exotic Goat.",
          "views": "31.5K",
          "duration": "0:18"
        }
      ]
    },
    "delivery_tiers": [
      {
        "id": "central",
        "label": "Central / Mainland core",
        "fee_ngn": 6000
      },
      {
        "id": "island",
        "label": "Island core",
        "fee_ngn": 7000
      },
      {
        "id": "lekki",
        "label": "Island / Lekki corridor",
        "fee_ngn": 8000
      },
      {
        "id": "outer",
        "label": "Outer mainland",
        "fee_ngn": 9000
      },
      {
        "id": "far",
        "label": "Far corridor",
        "fee_ngn": 12000
      }
    ],
    "lga_keywords": [
      [
        "ibeju",
        "Ibeju-Lekki"
      ],
      [
        "sangotedo",
        "Ibeju-Lekki"
      ],
      [
        "bogije",
        "Ibeju-Lekki"
      ],
      [
        "awoyaya",
        "Ibeju-Lekki"
      ],
      [
        "lakowe",
        "Ibeju-Lekki"
      ],
      [
        "eleko",
        "Ibeju-Lekki"
      ],
      [
        "lagos island",
        "Lagos Island"
      ],
      [
        "obalende",
        "Lagos Island"
      ],
      [
        "marina",
        "Lagos Island"
      ],
      [
        "idumota",
        "Lagos Island"
      ],
      [
        "broad street",
        "Lagos Island"
      ],
      [
        "cms",
        "Lagos Island"
      ],
      [
        "victoria island",
        "Eti-Osa"
      ],
      [
        "vi",
        "Eti-Osa"
      ],
      [
        "v.i",
        "Eti-Osa"
      ],
      [
        "ikoyi",
        "Eti-Osa"
      ],
      [
        "lekki",
        "Eti-Osa"
      ],
      [
        "ajah",
        "Eti-Osa"
      ],
      [
        "oniru",
        "Eti-Osa"
      ],
      [
        "admiralty",
        "Eti-Osa"
      ],
      [
        "chevron",
        "Eti-Osa"
      ],
      [
        "osapa",
        "Eti-Osa"
      ],
      [
        "ikota",
        "Eti-Osa"
      ],
      [
        "bourdillon",
        "Eti-Osa"
      ],
      [
        "banana island",
        "Eti-Osa"
      ],
      [
        "ebute-metta",
        "Lagos Mainland"
      ],
      [
        "ebute metta",
        "Lagos Mainland"
      ],
      [
        "yaba",
        "Lagos Mainland"
      ],
      [
        "onike",
        "Lagos Mainland"
      ],
      [
        "akoka",
        "Lagos Mainland"
      ],
      [
        "sabo",
        "Lagos Mainland"
      ],
      [
        "herbert macaulay",
        "Lagos Mainland"
      ],
      [
        "oyingbo",
        "Lagos Mainland"
      ],
      [
        "surulere",
        "Surulere"
      ],
      [
        "bode thomas",
        "Surulere"
      ],
      [
        "ojuelegba",
        "Surulere"
      ],
      [
        "aguda",
        "Surulere"
      ],
      [
        "itire",
        "Surulere"
      ],
      [
        "ikeja",
        "Ikeja"
      ],
      [
        "gra",
        "Ikeja"
      ],
      [
        "allen",
        "Ikeja"
      ],
      [
        "maryland",
        "Ikeja"
      ],
      [
        "opebi",
        "Ikeja"
      ],
      [
        "alausa",
        "Ikeja"
      ],
      [
        "oregun",
        "Ikeja"
      ],
      [
        "ogba",
        "Ikeja"
      ],
      [
        "awolowo way",
        "Ikeja"
      ],
      [
        "festac",
        "Amuwo-Odofin"
      ],
      [
        "amuwo",
        "Amuwo-Odofin"
      ],
      [
        "satellite town",
        "Amuwo-Odofin"
      ],
      [
        "mile 2",
        "Amuwo-Odofin"
      ],
      [
        "gbagada",
        "Kosofe"
      ],
      [
        "ogudu",
        "Kosofe"
      ],
      [
        "ketu",
        "Kosofe"
      ],
      [
        "ojota",
        "Kosofe"
      ],
      [
        "oworonshoki",
        "Kosofe"
      ],
      [
        "mile 12",
        "Kosofe"
      ],
      [
        "ikosi",
        "Kosofe"
      ],
      [
        "magodo",
        "Kosofe"
      ],
      [
        "ikorodu",
        "Ikorodu"
      ],
      [
        "epe",
        "Epe"
      ],
      [
        "badagry",
        "Badagry"
      ],
      [
        "apapa",
        "Apapa"
      ],
      [
        "mushin",
        "Mushin"
      ],
      [
        "idi-araba",
        "Mushin"
      ],
      [
        "idi araba",
        "Mushin"
      ],
      [
        "shomolu",
        "Shomolu"
      ],
      [
        "somolu",
        "Shomolu"
      ],
      [
        "bariga",
        "Shomolu"
      ],
      [
        "oshodi",
        "Oshodi-Isolo"
      ],
      [
        "isolo",
        "Oshodi-Isolo"
      ],
      [
        "ejigbo",
        "Oshodi-Isolo"
      ],
      [
        "ajao estate",
        "Oshodi-Isolo"
      ],
      [
        "agege",
        "Agege"
      ],
      [
        "alimosho",
        "Alimosho"
      ],
      [
        "egbeda",
        "Alimosho"
      ],
      [
        "ikotun",
        "Alimosho"
      ],
      [
        "igando",
        "Alimosho"
      ],
      [
        "idimu",
        "Alimosho"
      ],
      [
        "ipaja",
        "Alimosho"
      ],
      [
        "ifako",
        "Ifako-Ijaiye"
      ],
      [
        "ijaiye",
        "Ifako-Ijaiye"
      ],
      [
        "ojokoro",
        "Ifako-Ijaiye"
      ],
      [
        "ajegunle",
        "Ajeromi-Ifelodun"
      ],
      [
        "ajeromi",
        "Ajeromi-Ifelodun"
      ],
      [
        "ojo",
        "Ojo"
      ],
      [
        "okokomaiko",
        "Ojo"
      ],
      [
        "lasu",
        "Ojo"
      ]
    ],
    "group_buy": {
      "min_shares": 2,
      "max_shares": 10
    }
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
        "reading_kg": 78,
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
        "reading_kg": 62,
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
        "reading_kg": 46,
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
        "reading_kg": 74,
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
        "reading_kg": 68,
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
        "reading_kg": 42,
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
        "reading_kg": 72,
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
        "reading_kg": 70,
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
            "kg": 55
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
        "reading_kg": 60,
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
        "reading_kg": 45,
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
            "kg": 38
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
    },
    {
      "id": "SUP-090",
      "name": "Balami Christmas Ram",
      "breed": "Balami",
      "category": "Rams",
      "event_ready": true,
      "weight_kg": 74,
      "price_ngn": 365000,
      "status": "Reserved",
      "reserved_by": "ORD-1006",
      "listed": false,
      "age_months": 0,
      "sex": "Ram",
      "pen": "Pen A3 · Reserve & Hold Row",
      "headline": "Held for a Christmas Eve family feast.",
      "description": "A thick-set Balami reserved at the front desk and held at Suprema until Christmas Eve, then slaughtered, cleaned and delivered.",
      "images": {},
      "scale": {
        "reading_kg": 74,
        "weighed_at": "2026-12-05T08:00:00",
        "scale_id": "SCALE-02"
      },
      "vet": {
        "cleared": "2026-12-04",
        "by": "Dr. Tolu Bankole, DVM",
        "certificate": "VC-26-1290"
      },
      "passport": {
        "sire": "SUP-S03 · Balami Titan",
        "dam": "Suprema ewe line",
        "genetics": "Pure Balami",
        "birth": "2024-07-22",
        "microchip": "985 141 000 214 090",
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
            "kg": 74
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
      "wholesale": [],
      "section": "nutrition",
      "market_price_ngn": 40000,
      "stock_target": 250,
      "reorder_at": 60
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
      "wholesale": [],
      "section": "nutrition",
      "market_price_ngn": 24000,
      "stock_target": 150,
      "reorder_at": 40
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
      "wholesale": [],
      "section": "nutrition",
      "market_price_ngn": 27500,
      "stock_target": 120,
      "reorder_at": 30
    },
    {
      "id": "AGR-004",
      "name": "Vet Deworming & Multivitamin Pack",
      "short": "10-Head Flock Pack",
      "flagship": false,
      "price_ngn": 12500,
      "imported_avg_ngn": null,
      "unit_cost_ngn": 7800,
      "stock": 132,
      "unit": "pack",
      "visual": "box",
      "description": "Vet-dosed flock kit: broad-spectrum dewormer, a multivitamin and B-complex booster, a dosing syringe and a printed 90-day health calendar.",
      "benefits": [
        "Treats 10 head per pack",
        "Dewormer + multivitamin in one kit",
        "Recommended every 90 days"
      ],
      "wholesale": [],
      "section": "nutrition",
      "market_price_ngn": 17500,
      "stock_target": 200,
      "reorder_at": 40
    },
    {
      "id": "AGR-005",
      "name": "Elite Genetics & Breeding Kit",
      "short": "Fertility Minerals + AI Prep Kit",
      "flagship": false,
      "section": "nutrition",
      "price_ngn": 45000,
      "imported_avg_ngn": null,
      "market_price_ngn": 68000,
      "unit_cost_ngn": 26000,
      "stock": 64,
      "unit": "kit",
      "visual": "breedingkit",
      "stock_target": 120,
      "reorder_at": 20,
      "description": "Everything a breeding season needs before the vet arrives: chelated fertility minerals (zinc, selenium, vitamin E) for rams and ewes, plus a sterile AI preparation set with gloves, lubricant, sanitiser, a straw-thaw thermometer and a 21-day heat chart.",
      "benefits": [
        "Fertility minerals for 10 ewes + 2 rams",
        "Sterile AI preparation set",
        "Pairs with Suprema's in-house vet AI sessions"
      ],
      "wholesale": []
    },
    {
      "id": "EQP-101",
      "name": "Suprema Custom Animal Treadmill",
      "short": "Built In-House · Conditioning Treadmill",
      "flagship": false,
      "section": "equipment",
      "price_ngn": 1850000,
      "imported_avg_ngn": null,
      "market_price_ngn": 3600000,
      "unit_cost_ngn": 1120000,
      "stock": 8,
      "unit": "unit",
      "visual": "treadmill",
      "stock_target": 12,
      "reorder_at": 3,
      "description": "The treadmill that conditions our champions, designed and built at Suprema in Lagos: a 3m rubber-cleated belt, side rails sized for rams and goats, 0–8 km/h speed and 0–10% incline, with a heart-rate and distance display.",
      "benefits": [
        "Built and serviced locally in Lagos",
        "0–8 km/h speed · 0–10% incline",
        "Safety rails and emergency stop"
      ],
      "wholesale": []
    },
    {
      "id": "EQP-102",
      "name": "Heavy-Duty Transport & Show Cage",
      "short": "Ventilated Steel Crate · Farm & Arena",
      "flagship": false,
      "section": "equipment",
      "price_ngn": 420000,
      "imported_avg_ngn": null,
      "market_price_ngn": 650000,
      "unit_cost_ngn": 260000,
      "stock": 22,
      "unit": "cage",
      "visual": "cage",
      "stock_target": 30,
      "reorder_at": 6,
      "description": "Galvanised steel crate with ventilated side panels, a non-slip rubber floor and a slam-latch gate. Fits a 90kg ram, bolts into a pickup, or stands as a show-ring holding pen.",
      "benefits": [
        "Ventilated, non-slip and easy to hose down",
        "Fits rams up to 90kg",
        "Pickup tie-down points"
      ],
      "wholesale": []
    },
    {
      "id": "EQP-103",
      "name": "Pro Stainless Chain & Heavy-Duty Leash/Halter Set",
      "short": "Stainless Chain + Halter · Show & Arena",
      "flagship": false,
      "section": "equipment",
      "price_ngn": 38000,
      "imported_avg_ngn": null,
      "market_price_ngn": 55000,
      "unit_cost_ngn": 21000,
      "stock": 128,
      "unit": "set",
      "visual": "chain",
      "stock_target": 200,
      "reorder_at": 30,
      "description": "Marine-grade stainless lead chain with a swivel clip, a padded heavy-duty halter and a 2m braided leash. Rust-proof, chew-proof and gentle on the face.",
      "benefits": [
        "Rust-proof stainless steel",
        "Padded halter, gentle on the face",
        "Swivel clip stops tangles"
      ],
      "wholesale": []
    },
    {
      "id": "EQP-104",
      "name": "Arena Protective Horn & Muzzle Guard Kit",
      "short": "Training Guards · Welfare Kit",
      "flagship": false,
      "section": "equipment",
      "price_ngn": 26500,
      "imported_avg_ngn": null,
      "market_price_ngn": 42000,
      "unit_cost_ngn": 14500,
      "stock": 90,
      "unit": "kit",
      "visual": "guard",
      "stock_target": 120,
      "reorder_at": 20,
      "description": "Padded horn caps and a breathable muzzle guard for sparring, training and transport. Protects animals and handlers during conditioning sessions.",
      "benefits": [
        "Padded horn caps (pair) + muzzle guard",
        "Breathable, washable, adjustable",
        "Required for Suprema arena sparring"
      ],
      "wholesale": []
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
            "kg": 68
          },
          {
            "date": "2026-10-02",
            "kg": 70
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
      "id": "owner",
      "role": "Owner",
      "holder": "Folarin",
      "scope": "Full access",
      "permissions": {
        "pos": true,
        "stock": true,
        "pricing": true,
        "dispatch": true,
        "breeding": true,
        "finance": true,
        "crm": true,
        "staff": true
      }
    },
    {
      "id": "manager",
      "role": "Manager",
      "holder": "Mrs. Bisola Akande",
      "scope": "Operations, sports & staff",
      "permissions": {
        "pos": true,
        "stock": true,
        "pricing": false,
        "dispatch": true,
        "breeding": true,
        "finance": true,
        "crm": true,
        "staff": true
      }
    },
    {
      "id": "supervisor",
      "role": "Supervisor",
      "holder": "Mr. Emeka Nwankwo",
      "scope": "Daily orders, pens & maternity",
      "permissions": {
        "pos": false,
        "stock": true,
        "pricing": false,
        "dispatch": true,
        "breeding": true,
        "finance": false,
        "crm": false,
        "staff": false
      }
    },
    {
      "id": "receptionist",
      "role": "Receptionist",
      "holder": "Blessing Okoro",
      "scope": "Front desk, kiosk & intake",
      "permissions": {
        "pos": true,
        "stock": false,
        "pricing": false,
        "dispatch": false,
        "breeding": false,
        "finance": false,
        "crm": true,
        "staff": false
      }
    },
    {
      "id": "geneticist",
      "role": "Geneticist",
      "holder": "Dr. Amina Sule",
      "scope": "Semen bank, AI & passports",
      "permissions": {
        "pos": false,
        "stock": false,
        "pricing": false,
        "dispatch": false,
        "breeding": true,
        "finance": false,
        "crm": false,
        "staff": false
      }
    },
    {
      "id": "farm_worker",
      "role": "Farm Worker",
      "holder": "Musa Ibrahim",
      "scope": "Feeding, pens & weights",
      "permissions": {
        "pos": false,
        "stock": true,
        "pricing": false,
        "dispatch": false,
        "breeding": false,
        "finance": false,
        "crm": false,
        "staff": false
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
      "offset_minutes": 4180,
      "order_type": "standard",
      "deposit_ngn": 0,
      "discount_pct": 0,
      "list_unit_price_ngn": 360000
    },
    {
      "ref": "ORD-1002",
      "item_type": "agro",
      "item_id": "AGR-001",
      "item_name": "Suprema Multivitamin Salt Lick",
      "quantity": 6,
      "unit_price_ngn": 9500,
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
      "total_ngn": 57000,
      "status": "Completed",
      "offset_minutes": 2890,
      "order_type": "standard",
      "deposit_ngn": 0,
      "discount_pct": 5,
      "list_unit_price_ngn": 10000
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
      "offset_minutes": 1210,
      "order_type": "standard",
      "deposit_ngn": 0,
      "discount_pct": 0,
      "list_unit_price_ngn": 285000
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
      "offset_minutes": 365,
      "order_type": "standard",
      "deposit_ngn": 0,
      "discount_pct": 0,
      "list_unit_price_ngn": 18500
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
      "offset_minutes": 118,
      "order_type": "standard",
      "deposit_ngn": 0,
      "discount_pct": 0,
      "list_unit_price_ngn": 205000
    },
    {
      "ref": "ORD-1006",
      "item_type": "animal",
      "item_id": "SUP-090",
      "item_name": "Balami Christmas Ram",
      "quantity": 1,
      "unit_price_ngn": 365000,
      "fulfillment": "processed",
      "processing_fee_ngn": 15000,
      "delivery_zone": "vi",
      "delivery_fee_ngn": 7000,
      "delivery_slot": "8:00 AM – 10:00 AM",
      "customer_name": "Alhaji Musa Dantata",
      "customer_phone": "0805 555 0190",
      "customer_address": "5 Raymond Njoku Street, Ikoyi",
      "notes": "Christmas Eve family feast · slaughter that morning",
      "channel": "Reception Kiosk",
      "total_ngn": 387000,
      "status": "Pending",
      "offset_minutes": 95,
      "order_type": "hold",
      "deposit_ngn": 78000,
      "discount_pct": 0,
      "list_unit_price_ngn": 365000,
      "delivery_offset_days": 14
    },
    {
      "ref": "ORD-1007",
      "item_type": "agro",
      "item_id": "EQP-103",
      "item_name": "Pro Stainless Chain & Heavy-Duty Leash/Halter Set",
      "quantity": 12,
      "unit_price_ngn": 33440,
      "fulfillment": null,
      "processing_fee_ngn": 0,
      "delivery_zone": "collect",
      "delivery_fee_ngn": 0,
      "delivery_slot": "10:00 AM – 12:00 PM",
      "customer_name": "Lagos Arena Stables Ltd",
      "customer_phone": "0811 555 0121",
      "customer_address": "Collected at front desk",
      "notes": "Wholesale tier · 12% off",
      "channel": "Storefront",
      "total_ngn": 401280,
      "status": "Dispatched",
      "offset_minutes": 640,
      "order_type": "standard",
      "deposit_ngn": 0,
      "discount_pct": 12,
      "list_unit_price_ngn": 38000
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
          "remark": "",
          "lga": ""
        },
        {
          "name": "Segun Ojo",
          "address": "Allen Avenue, Ikeja",
          "remark": "Compliments from Damilola",
          "lga": ""
        },
        {
          "name": "Aunty Bisi",
          "address": "Bode Thomas St, Surulere",
          "remark": "Compliments from the Ojo family",
          "lga": ""
        },
        {
          "name": "Pastor & Mrs. Ade",
          "address": "Chevron Drive, Lekki",
          "remark": "Season's greetings from Segun",
          "lga": ""
        }
      ],
      "status": "Dispatched",
      "offset_minutes": 1680,
      "organiser_name": "Damilola Ojo",
      "organiser_phone": "0802 555 0119",
      "organiser_email": "damilola.ojo@example.com",
      "organiser_share_ngn": 87500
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
          "unit_price_ngn": 8000,
          "line_total_ngn": 400000
        }
      ],
      "est_monthly_ngn": 409000,
      "notes": "Supply for 14 member farms",
      "status": "Contacted",
      "offset_minutes": 3020,
      "items_total_ngn": 400000,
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
    },
    {
      "product_id": "EQP-103",
      "delta": -12,
      "reason": "Storefront sale · ORD-1007",
      "offset_minutes": 640
    },
    {
      "product_id": "AGR-005",
      "delta": 20,
      "reason": "Restock received · Inventory",
      "offset_minutes": 1500
    },
    {
      "product_id": "EQP-101",
      "delta": -1,
      "reason": "Front desk sale · Ikeja stable",
      "offset_minutes": 2200
    }
  ],
  "raise_plans": [
    {
      "ref": "RSP-5001",
      "starter_id": "RS-BAL",
      "months": 12,
      "plan_id": "champion",
      "customer_name": "Chief Adewale",
      "phone": "+44 7700 900 412",
      "email": "adewale@example.co.uk",
      "notes": "Eid-el-Kabir 2027 family ram · send monthly photos to London",
      "channel": "Storefront",
      "status": "Active",
      "offset_minutes": 9000
    },
    {
      "ref": "RSP-5002",
      "starter_id": "RS-UDA",
      "months": 18,
      "plan_id": "standard",
      "customer_name": "Kwame Mensah",
      "phone": "+233 24 555 0187",
      "email": "kwame.mensah@example.com",
      "notes": "Raising for the 2028 Accra show season",
      "channel": "Storefront",
      "status": "Active",
      "offset_minutes": 20000
    },
    {
      "ref": "RSP-5003",
      "starter_id": "RS-GOAT",
      "months": 6,
      "plan_id": "standard",
      "customer_name": "Mrs. Funmi Lawal",
      "phone": "0817 555 0133",
      "email": "",
      "notes": "Daughter's wedding in June",
      "channel": "Reception Kiosk",
      "status": "Pending",
      "offset_minutes": 300
    }
  ],
  "sport_bookings": [
    {
      "ref": "SPT-6001",
      "booking_type": "entry",
      "event_id": "EVT-01",
      "weight_class": "light",
      "ram_name": "Small But Mighty",
      "ram_weight_kg": 51,
      "name": "Ibadan Ram Lovers Club",
      "phone": "0803 555 0150",
      "seats": 0,
      "seat_tier": "",
      "session_type": "",
      "session_date": null,
      "session_slot": "",
      "amount_ngn": 25000,
      "notes": "",
      "status": "Confirmed",
      "offset_minutes": 2600
    },
    {
      "ref": "SPT-6002",
      "booking_type": "entry",
      "event_id": "EVT-01",
      "weight_class": "heavy",
      "ram_name": "Oduduwa",
      "ram_weight_kg": 74,
      "name": "Ikorodu Fight Stable",
      "phone": "0813 555 0161",
      "seats": 0,
      "seat_tier": "",
      "session_type": "",
      "session_date": null,
      "session_slot": "",
      "amount_ngn": 25000,
      "notes": "Arriving with 2 handlers",
      "status": "Pending",
      "offset_minutes": 420
    },
    {
      "ref": "SPT-6003",
      "booking_type": "spectator",
      "event_id": "EVT-01",
      "weight_class": "",
      "ram_name": "",
      "ram_weight_kg": 0,
      "name": "Mr. & Mrs. Bankole",
      "phone": "0809 555 0177",
      "seats": 4,
      "seat_tier": "ringside",
      "session_type": "",
      "session_date": null,
      "session_slot": "",
      "amount_ngn": 60000,
      "notes": "",
      "status": "Confirmed",
      "offset_minutes": 1500
    },
    {
      "ref": "SPT-6004",
      "booking_type": "gym",
      "event_id": "",
      "weight_class": "",
      "ram_name": "Kabiyesi",
      "ram_weight_kg": 71,
      "name": "Chief Adewale",
      "phone": "+44 7700 900 412",
      "seats": 0,
      "seat_tier": "",
      "session_type": "treadmill",
      "session_date_offset_days": 2,
      "session_slot": "7:00 AM",
      "amount_ngn": 12000,
      "notes": "Owner watching on Champion Cam",
      "status": "Confirmed",
      "offset_minutes": 700
    }
  ],
  "challenges": [
    {
      "ref": "CHL-7001",
      "contender_id": "CT-02",
      "challenger_ram": "Eko Warrior",
      "challenger_owner": "Lagos Island Stable · Mr. Sanni",
      "challenger_weight_kg": 65,
      "proposed_date_offset_days": 20,
      "phone": "0806 555 0102",
      "notes": "Best of three rounds, Suprema arena rules",
      "status": "Accepted",
      "offset_minutes": 3000
    },
    {
      "ref": "CHL-7002",
      "contender_id": "CT-01",
      "challenger_ram": "Iron Horn",
      "challenger_owner": "Kano Ram Breeders Collective",
      "challenger_weight_kg": 76,
      "proposed_date_offset_days": 35,
      "phone": "0803 555 0188",
      "notes": "Undefeated in Kano this season",
      "status": "Pending",
      "offset_minutes": 240
    }
  ],
  "hospitality_bookings": [
    {
      "ref": "HSP-8001",
      "team_name": "Nii Armah Stables",
      "country": "Ghana",
      "contact_name": "Nii Armah",
      "phone": "+233 20 555 0144",
      "email": "nii.armah@example.com",
      "arrival_offset_days": 14,
      "nights": 4,
      "rams": 3,
      "handlers": 2,
      "services": [
        "stabling",
        "feeding",
        "vet",
        "gym",
        "lodging"
      ],
      "notes": "Black Mamba plus two sparring partners",
      "status": "Confirmed",
      "offset_minutes": 4300
    },
    {
      "ref": "HSP-8002",
      "team_name": "Écurie Houénou",
      "country": "Benin Republic",
      "contact_name": "Koffi Houénou",
      "phone": "+229 97 55 01 23",
      "email": "",
      "arrival_offset_days": 28,
      "nights": 3,
      "rams": 2,
      "handlers": 2,
      "services": [
        "stabling",
        "feeding",
        "vet",
        "lodging"
      ],
      "notes": "French-speaking handlers",
      "status": "Pending",
      "offset_minutes": 900
    }
  ],
  "staff_reports": [
    {
      "ref": "RPT-9001",
      "role": "manager",
      "title": "Weekly summary: Christmas demand and arena bookings",
      "summary": "Christmas ram demand is ahead of last year: 3 Reserve & Hold orders this week and steady kiosk walk-ins. The Christmas Ram Classic has only 1 heavyweight slot left. Ghana team confirmed for 4 nights. Request: approve a second weekend dispatch run on 20 Dec.",
      "shift": "Full day",
      "flag": "Needs attention",
      "recipients": [
        "owner"
      ],
      "reviewed": false,
      "reviewed_by": "",
      "offset_minutes": 420
    },
    {
      "ref": "RPT-9002",
      "role": "supervisor",
      "title": "Supervisor daily report: dispatch on time, pens clean",
      "summary": "All Lekki and VI deliveries left by 08:15. Pens A–D cleaned and inspected. Salt-lick stock healthy at 240 blocks. SUP-041 eating slowly; vet to check tomorrow morning.",
      "shift": "Full day",
      "flag": "On track",
      "recipients": [
        "manager",
        "owner"
      ],
      "reviewed": true,
      "reviewed_by": "manager",
      "offset_minutes": 1300
    },
    {
      "ref": "RPT-9003",
      "role": "geneticist",
      "title": "Breeding update: SUP-F112 near term, 18 straws banked",
      "summary": "SUP-F112 is close to lambing; moved to watch status in the indoor ward. Ogun Valley AI session confirmed for 6 does. Semen bank holds 18 graded straws from the Giant Exotic sire.",
      "shift": "Morning shift (6am–2pm)",
      "flag": "On track",
      "recipients": [
        "supervisor",
        "owner"
      ],
      "reviewed": false,
      "reviewed_by": "",
      "offset_minutes": 600
    },
    {
      "ref": "RPT-9004",
      "role": "receptionist",
      "title": "End-of-day desk report: 6 walk-ins, 1 Christmas hold",
      "summary": "6 walk-in customers today. 1 kiosk sale (Yankasa ram) and 1 Reserve & Hold until Christmas Eve for Alhaji Dantata. 1 Buy & Raise enquiry (young goat). Cash and transfer totals match the POS.",
      "shift": "Full day",
      "flag": "On track",
      "recipients": [
        "supervisor"
      ],
      "reviewed": true,
      "reviewed_by": "supervisor",
      "offset_minutes": 1500
    },
    {
      "ref": "RPT-9005",
      "role": "farm_worker",
      "title": "Morning shift: feeding done, Pen B salt lick replaced",
      "summary": "All four pens fed by 06:45 and water troughs refilled. Pen A mucked out and re-bedded. Pen B salt-lick block was thin, so I replaced it from the store (1 block). SUP-041 ate slowly; told the supervisor.",
      "shift": "Morning shift (6am–2pm)",
      "flag": "Needs attention",
      "recipients": [
        "supervisor"
      ],
      "reviewed": false,
      "reviewed_by": "",
      "offset_minutes": 180
    }
  ],
  "crm_customers": [
    {
      "name": "Alhaji Musa Dantata",
      "email": "musa.dantata@example.com",
      "phone": "0805 555 0190",
      "source": "Founding VIP · Ikoyi",
      "lifetime_spend_ngn": 1180000,
      "orders_hist": 6,
      "has_account": true,
      "last_activity_offset_minutes": 20000
    },
    {
      "name": "Chief Adewale",
      "email": "adewale@example.co.uk",
      "phone": "+44 7700 900 412",
      "source": "Diaspora · London",
      "lifetime_spend_ngn": 720000,
      "orders_hist": 5,
      "has_account": true,
      "last_activity_offset_minutes": 15000
    },
    {
      "name": "Engr. Chidi Okeke",
      "email": "chidi.okeke@example.com",
      "phone": "0818 555 0109",
      "source": "Corporate gifting · VI",
      "lifetime_spend_ngn": 540000,
      "orders_hist": 3,
      "has_account": true,
      "last_activity_offset_minutes": 30000
    },
    {
      "name": "Mrs. Kemi Adeyemi",
      "email": "kemi.adeyemi@example.com",
      "phone": "0803 555 0142",
      "source": "Referral",
      "lifetime_spend_ngn": 240000,
      "orders_hist": 2,
      "has_account": true,
      "last_activity_offset_minutes": 40000
    },
    {
      "name": "Dr. Ngozi Eze",
      "email": "ngozi.eze@example.com",
      "phone": "0807 555 0115",
      "source": "Instagram",
      "lifetime_spend_ngn": 310000,
      "orders_hist": 2,
      "has_account": true,
      "last_activity_offset_minutes": 26000
    },
    {
      "name": "Fatima Abubakar",
      "email": "fatima.abubakar@example.com",
      "phone": "0703 555 0168",
      "source": "WhatsApp",
      "lifetime_spend_ngn": 205000,
      "orders_hist": 1,
      "has_account": true,
      "last_activity_offset_minutes": 50000
    },
    {
      "name": "Kwame Mensah",
      "email": "kwame.mensah@example.com",
      "phone": "+233 24 555 0187",
      "source": "Diaspora · Accra",
      "lifetime_spend_ngn": 150000,
      "orders_hist": 1,
      "has_account": true,
      "last_activity_offset_minutes": 21000
    },
    {
      "name": "Aisha Bello",
      "email": "",
      "phone": "0816 555 0140",
      "source": "Walk-in",
      "lifetime_spend_ngn": 85000,
      "orders_hist": 1,
      "has_account": false,
      "last_activity_offset_minutes": 60000
    }
  ],
  "crm_campaigns": [
    {
      "ref": "CMP-101",
      "channel": "WhatsApp",
      "audience": "vip_gold",
      "subject": "Christmas Ram Gift Hamper",
      "message": "Season's greetings from Suprema! As a VIP Gold customer you get free Lagos delivery and a free salt-lick block with any Christmas ram reserved before 20 December. Reply YES and we'll hold one for you.",
      "offer": "Free delivery + free salt-lick block",
      "recipients_count": 4,
      "offset_minutes": 2000
    }
  ]
};
