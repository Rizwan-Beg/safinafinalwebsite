"""
Automated Conversation Regression & Failure-Handling Test Suite (TEST A - TEST H).
"""

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.catalog import set_catalog_override, set_catalog_service_unavailable, set_runtime_catalog_snapshot
from app.graph import run_consultant_turn
from app.memory import memory_store
from eval.benchmark import make_synthetic_image_base64


class TestSafinaChatbotRegressions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(Path(__file__).parent / "dataset.json", "r", encoding="utf-8") as f:
            cls.dataset = json.load(f)

    def setUp(self):
        set_catalog_service_unavailable(False)
        set_catalog_override(self.dataset["catalog"])

    def tearDown(self):
        set_catalog_service_unavailable(False)
        set_catalog_override(None)

    def test_a_traditional_living_room_retrieves_immediately(self):
        sid = "reg_test_a"
        memory_store.clear_session(sid)
        res = run_consultant_turn(sid, "Traditional rugs for a living room.", allow_llm_synthesis=False)
        self.assertIn("search_catalog_and_rank", res["tools_used"])
        self.assertFalse(res["clarification_needed"])
        self.assertGreaterEqual(len(res["recommended_products"]), 3)

    def test_b_c_d_e_f_g_h_full_customer_journey(self):
        sid = "reg_test_journey"
        memory_store.clear_session(sid)

        # TEST B: Room image upload + recommendation request
        room_b64 = make_synthetic_image_base64("warm_beige_walnut_room")
        r_b = run_consultant_turn(
            sid,
            "Which rug would make this room look more luxurious?",
            image_base64=room_b64,
            allow_llm_synthesis=False,
        )
        self.assertIn("analyze_room_or_rug_image", r_b["tools_used"])
        self.assertIn("search_catalog_and_rank", r_b["tools_used"])
        self.assertGreaterEqual(len(r_b["recommended_products"]), 3)
        ra = r_b["room_analysis_summary"]
        self.assertIn("visual_observations", ra)
        self.assertIn("ai_estimates", ra)
        self.assertFalse(ra["ai_estimates"]["is_calibrated_measurement"])
        self.assertTrue(ra["design_recommendations"]["inventory_checked"])

        # TEST C: Walnut furniture follow-up preserves room context
        r_c = run_consultant_turn(sid, "Show me rugs that complement walnut furniture.", allow_llm_synthesis=False)
        self.assertIsNotNone(r_c["room_analysis_summary"])
        self.assertIn("walnut", r_c["active_preferences"]["furniture"])
        self.assertGreaterEqual(len(r_c["recommended_products"]), 3)

        # TEST D: 6x9 FT preserves customer size and does not override with 8x10
        r_d = run_consultant_turn(sid, "6x9 FT.", allow_llm_synthesis=False)
        self.assertEqual(r_d["active_preferences"]["preferred_size"], "6x9 ft")
        self.assertEqual(r_d["room_analysis_summary"]["recommended_size"], "6x9 ft")
        self.assertEqual(r_d["room_analysis_summary"]["size_source"], "customer")
        self.assertEqual(r_d["recommended_products"][0]["size"], "6x9 ft")

        # TEST E: Give me rugs directly retrieves immediately while keeping 6x9 ft & walnut
        r_e = run_consultant_turn(sid, "Give me rugs directly.", allow_llm_synthesis=False)
        self.assertIn("search_catalog_and_rank", r_e["tools_used"])
        self.assertFalse(r_e["clarification_needed"])
        self.assertEqual(r_e["active_preferences"]["preferred_size"], "6x9 ft")
        self.assertGreaterEqual(len(r_e["recommended_products"]), 2)
        for p in r_e["recommended_products"]:
            self.assertEqual(p["size"], "6x9 ft")

        # TEST F: I don't like the navy rugs excludes navy alternatives
        r_f = run_consultant_turn(sid, "I don't like the navy rugs.", allow_llm_synthesis=False)
        self.assertIn("Navy", r_f["active_preferences"]["disliked_colors"])
        for prod in r_f["recommended_products"]:
            self.assertNotIn("navy", [c.lower() for c in prod["colors"]])

        # TEST G: Compare the first two rugs uses previously displayed IDs
        expected_pair = [p["id"] for p in r_f["recommended_products"][:2]]
        r_g = run_consultant_turn(sid, "Compare the first two rugs.", allow_llm_synthesis=False)
        self.assertIn("compare_rugs", r_g["tools_used"])
        self.assertIsNotNone(r_g["comparison"])
        compared_ids = [item["id"] for item in r_g["comparison"]["items"][:2]]
        self.assertEqual(compared_ids, expected_pair)

        # TEST H: Show me something more luxurious reranks by material & price
        r_h = run_consultant_turn(sid, "Show me something more luxurious.", allow_llm_synthesis=False)
        self.assertTrue(r_h["active_preferences"]["premium_bias"])
        self.assertGreaterEqual(len(r_h["recommended_products"]), 2)
        self.assertIn("Silk", r_h["recommended_products"][0]["material"])

    def test_inventory_grounded_vision_omits_unavailable_colors(self):
        # Catalog with ONLY Terracotta and Ivory (no Navy, Emerald, or Ruby!)
        set_catalog_override([
            {
                "id": "only_terracotta",
                "title": "Terracotta Wool Rug",
                "material": "Wool",
                "style": "Traditional",
                "colors": ["Terracotta", "Ivory"],
                "size": "4x6 ft",
                "price_inr": 24500,
                "in_stock": True,
            }
        ])
        sid = "reg_test_inv_colors"
        memory_store.clear_session(sid)
        room_b64 = make_synthetic_image_base64("warm_beige_walnut_room")
        res = run_consultant_turn(sid, "Recommend a rug for this room", image_base64=room_b64, allow_llm_synthesis=False)
        rec_colors = [c.lower() for c in res["room_analysis_summary"]["recommended_colors"]]
        self.assertNotIn("navy", rec_colors)
        self.assertNotIn("emerald", rec_colors)
        self.assertNotIn("ruby", rec_colors)
        self.assertEqual(res["recommended_products"][0]["id"], "only_terracotta")

    def test_multivariant_size_lookup_and_unavailable_size_fallback(self):
        set_catalog_override([
            {
                "id": "multi_var_rug",
                "title": "Multi-Size Mughal Rug",
                "material": "Wool & Silk",
                "style": "Traditional",
                "colors": ["Ivory", "Gold"],
                "variants": [
                    {"id": "v4x6", "title": "4x6 ft", "prices": [{"currency_code": "inr", "amount": 25000}]},
                    {"id": "v6x9", "title": "6x9 ft", "prices": [{"currency_code": "inr", "amount": 48000}]},
                ],
            },
            {
                "id": "only_8x10_rug",
                "title": "Large 8x10 Heritage Rug",
                "material": "Wool",
                "style": "Traditional",
                "colors": ["Ivory"],
                "size": "8x10 ft",
                "price_inr": 65000,
                "in_stock": True,
            },
        ])
        sid = "reg_test_multivar"
        memory_store.clear_session(sid)
        res = run_consultant_turn(sid, "Show me a 6x9 ft traditional rug", allow_llm_synthesis=False)
        self.assertEqual(len(res["recommended_products"]), 1)
        self.assertEqual(res["recommended_products"][0]["id"], "multi_var_rug")
        self.assertEqual(res["recommended_products"][0]["size"], "6x9 ft")
        self.assertFalse(res["recommended_products"][0]["is_size_alternative"])

        # Unavailable size (9x12 ft) cleanly returns alternatives labelled as alternatives
        res_unavail = run_consultant_turn(sid, "Show me a 9x12 ft traditional rug", allow_llm_synthesis=False)
        self.assertGreaterEqual(len(res_unavail["recommended_products"]), 1)
        self.assertTrue(res_unavail["recommended_products"][0]["is_size_alternative"])
        self.assertIn("unavailable", res_unavail["recommended_products"][0]["size_match_note"].lower())

    def test_failure_handling_service_unavailable_missing_price_and_bad_image(self):
        # 1. Missing price & missing thumbnail handled gracefully
        set_catalog_override([
            {
                "id": "no_price_rug",
                "title": "Bespoke Heritage Silk Carpet",
                "style": "Traditional",
                "colors": ["Ivory"],
                "size": "6x9 ft",
                "price_inr": 0,
                "thumbnail": "",
                "in_stock": True,
            }
        ])
        sid = "reg_test_failures"
        memory_store.clear_session(sid)
        r_np = run_consultant_turn(sid, "Give me rugs directly", allow_llm_synthesis=False)
        self.assertEqual(r_np["recommended_products"][0]["price_display"], "Price on request")

        # 2. Corrupted image upload does not crash
        r_bad_img = run_consultant_turn(sid, "Analyze this room", image_base64="not_valid_base64!!!", allow_llm_synthesis=False)
        self.assertEqual(r_bad_img["room_analysis_summary"]["status"], "error")

        # 3. Medusa catalog unavailable never fabricates products
        set_catalog_service_unavailable(True)
        r_down = run_consultant_turn(sid, "Give me rugs directly", allow_llm_synthesis=False)
        self.assertEqual(r_down["catalog_status"], "service_unavailable")
        self.assertEqual(r_down["recommended_products"], [])
        self.assertIn("temporarily unreachable", r_down["answer"].lower())

    def test_medusa_query_graph_snapshot_ingestion(self):
        set_catalog_override(None)
        set_catalog_service_unavailable(False)
        set_runtime_catalog_snapshot([
            {
                "id": "prod_qg_1",
                "title": "Safina Mughal Silk & Wool Rug",
                "handle": "safina-mughal-silk-wool",
                "status": "published",
                "description": "Hand-knotted ivory and gold heirloom carpet",
                "thumbnail": "https://res.cloudinary.com/demo/image/upload/rug.jpg",
                "metadata": {"material": "Wool & Silk", "colors": ["Ivory", "Gold"], "style": "Traditional"},
                "variants": [
                    {
                        "id": "var_1",
                        "title": "6x9 ft",
                        "manage_inventory": True,
                        "inventory_quantity": 2,
                        "price_set": {"prices": [{"currency_code": "inr", "amount": 42000}]},
                    }
                ],
            },
            {
                "id": "prod_demo_shirt",
                "title": "Medusa T-Shirt",
                "handle": "t-shirt",
                "status": "published",
                "variants": [],
            },
        ])
        sid = "reg_test_snapshot"
        memory_store.clear_session(sid)
        res = run_consultant_turn(sid, "Show rugs under ₹50,000", allow_llm_synthesis=False)
        self.assertEqual(res["catalog_status"], "ok")
        self.assertEqual(len(res["recommended_products"]), 1)
        self.assertEqual(res["recommended_products"][0]["id"], "prod_qg_1")
        self.assertEqual(res["recommended_products"][0]["price_inr"], 44100)  # 42000 * 1.05 GST
        self.assertEqual(res["recommended_products"][0]["size"], "6x9 ft")

    def test_required_suite_a_through_g(self):
        # Rich catalog with 2x3 accent, multiple 8x10s, navy vs non-navy blue, and ivory/burgundy
        catalog = [
            {
                "id": "rug_2x3_accent",
                "title": "Kilim Door Mat 2x3",
                "style": "Tribal",
                "material": "Wool",
                "colors": ["Ivory", "Red"],
                "size": "2x3 ft",
                "price_inr": 6500,
                "in_stock": True,
            },
            {
                "id": "rug_navy_8x10",
                "title": "Royal Navy Medallion Rug",
                "style": "Traditional",
                "material": "Wool & Silk",
                "colors": ["Navy", "Gold"],
                "size": "8x10 ft",
                "price_inr": 72000,
                "in_stock": True,
                "thumbnail": "/images/navy.jpg",
            },
            {
                "id": "rug_blue_sky_8x10",
                "title": "Powder Blue Heritage Rug",
                "style": "Traditional",
                "material": "Hand-Knotted Wool",
                "colors": ["Blue", "Ivory"],
                "size": "8x10 ft",
                "price_inr": 58000,
                "in_stock": True,
                "thumbnail": "/images/blue.jpg",
            },
            {
                "id": "rug_ivory_burgundy_8x10",
                "title": "Mughal Ivory & Burgundy Carpet",
                "style": "Traditional",
                "material": "Hand-Knotted Wool & Silk",
                "colors": ["Ivory", "Burgundy"],
                "variants": [
                    {"id": "v_6x9", "title": "6x9 ft", "prices": [{"currency_code": "inr", "amount": 42000}]},
                    {"id": "v_8x10", "title": "8x10 ft", "prices": [{"currency_code": "inr", "amount": 60000}]},
                ],
                "in_stock": True,
                "thumbnail": "/images/ivory_burgundy.jpg",
            },
            {
                "id": "rug_emerald_8x10",
                "title": "Emerald Garden Wool Rug",
                "style": "Traditional",
                "material": "Natural Wool",
                "colors": ["Emerald", "Ivory"],
                "size": "8x10 ft",
                "price_inr": 54000,
                "in_stock": True,
                "thumbnail": "/images/emerald.jpg",
            },
            {
                "id": "rug_camel_8x10",
                "title": "Camel Heritage Wool Rug",
                "style": "Traditional",
                "material": "Natural Wool",
                "colors": ["Camel", "Ivory"],
                "size": "8x10 ft",
                "price_inr": 49000,
                "in_stock": True,
                "thumbnail": "/images/camel.jpg",
            },
            {
                "id": "rug_sage_8x10",
                "title": "Sage Botanical Wool Rug",
                "style": "Traditional",
                "material": "Natural Wool",
                "colors": ["Sage", "Cream"],
                "size": "8x10 ft",
                "price_inr": 51000,
                "in_stock": True,
                "thumbnail": "/images/sage.jpg",
            },
        ]
        set_catalog_override(catalog)
        sid = "req_suite_ag"
        memory_store.clear_session(sid)

        # Pre-set room/furniture/budget context + room photo to test non-destructive updates in E & F
        room_b64 = make_synthetic_image_base64("warm_beige_walnut_room")
        run_consultant_turn(
            sid,
            "My living room has walnut furniture and a budget under ₹80,000.",
            image_base64=room_b64,
            allow_llm_synthesis=False,
        )

        # Design advice separation test: should NOT trigger product search
        r_design = run_consultant_turn(sid, "What colours complement walnut furniture?", allow_llm_synthesis=False)
        self.assertEqual(r_design["intent"], "design_advice")
        self.assertEqual(r_design["tools_used"], [])
        self.assertEqual(r_design["recommended_products"], [])

        # B. Size advice must NOT trigger product retrieval or return previous product list
        r_b = run_consultant_turn(sid, "What sizes would be best for my living room?", allow_llm_synthesis=False)
        self.assertEqual(r_b["intent"], "size_advice")
        self.assertEqual(r_b["tools_used"], [])
        self.assertEqual(r_b["recommended_products"], [])
        self.assertIn("5×8", r_b["answer"])
        self.assertIn("8×10", r_b["answer"])
        self.assertIn("2×3", r_b["answer"])

        # A. Negative preference stored ("I don't like navy rugs."), navy excluded, blue preserved
        r_a = run_consultant_turn(sid, "I don't like navy rugs.", allow_llm_synthesis=False)
        self.assertIn("Navy", r_a["active_preferences"]["excluded_colours"])
        for p in r_a["recommended_products"]:
            self.assertNotEqual(p["id"], "rug_navy_8x10")

        # C. "Show me 8×10 rugs." searches all variants, excludes navy & 2x3 accent, includes blue
        r_c = run_consultant_turn(sid, "Show me 8×10 rugs.", allow_llm_synthesis=False)
        self.assertEqual(r_c["active_preferences"]["requested_size"], "8x10 ft")
        rec_ids_c = [p["id"] for p in r_c["recommended_products"]]
        self.assertGreaterEqual(len(rec_ids_c), 4)
        self.assertNotIn("rug_navy_8x10", rec_ids_c)
        self.assertNotIn("rug_2x3_accent", rec_ids_c)
        for p in r_c["recommended_products"]:
            self.assertEqual(p["size"], "8x10 ft")

        # D. "Show me more options." returns NEW unseen products (never repeats identical list)
        r_d = run_consultant_turn(sid, "Show me more options.", allow_llm_synthesis=False)
        rec_ids_d = [p["id"] for p in r_d["recommended_products"]]
        self.assertTrue(len(rec_ids_d) >= 1)
        self.assertTrue(set(rec_ids_d).isdisjoint(set(rec_ids_c)))
        self.assertNotIn("rug_navy_8x10", rec_ids_d)

        # Calling "Show me more options." again when all matching inventory is exhausted explains clearly
        r_d2 = run_consultant_turn(sid, "Show me more options.", allow_llm_synthesis=False)
        self.assertTrue(r_d2["no_new_options"])
        self.assertEqual(r_d2["recommended_products"], [])

        # E. "I prefer ivory and burgundy." updates colour prefs while preserving walnut, 8x10, budget
        r_e = run_consultant_turn(sid, "I prefer ivory and burgundy.", allow_llm_synthesis=False)
        prefs_e = r_e["active_preferences"]
        self.assertIn("Ivory", prefs_e["preferred_colours"])
        self.assertIn("Burgundy", prefs_e["preferred_colours"])
        self.assertIn("walnut", prefs_e["furniture_type"])
        self.assertEqual(prefs_e["requested_size"], "8x10 ft")
        self.assertEqual(prefs_e["budget"], 80000)
        self.assertEqual(r_e["recommended_products"][0]["id"], "rug_ivory_burgundy_8x10")

        # F. "Can I see how this rug looks in my room?" connects to VIZDECK with selected rug + room
        r_f = run_consultant_turn(sid, "Can I see how this rug looks in my room?", allow_llm_synthesis=False)
        self.assertEqual(r_f["intent"], "visualize")
        viz_href = r_f["handoff_action"]["actions"][0]["href"]
        self.assertIn("/visualizer?", viz_href)
        self.assertIn("rug_ivory_burgundy_8x10", viz_href)
        self.assertIn("useChatRoom=1", viz_href)

        # G. "Compare the top two rugs." compares actual products with specs
        r_g = run_consultant_turn(sid, "Compare the top two rugs.", allow_llm_synthesis=False)
        self.assertEqual(r_g["intent"], "compare")
        self.assertGreaterEqual(len(r_g["comparison"]["items"]), 2)
        self.assertEqual(r_g["comparison"]["items"][0]["id"], "rug_ivory_burgundy_8x10")

    def test_final_ui_separation_markdown_and_verified_policies(self):
        set_catalog_override(self.dataset["catalog"])
        sid = "final_ui_sep_suite"
        memory_store.clear_session(sid)

        # Case 1: "Show me traditional rugs for my living room."
        r1 = run_consultant_turn(
            sid,
            "Show me traditional rugs for my living room.",
            allow_llm_synthesis=False,
        )
        self.assertIn("message", r1)
        self.assertIn("products", r1)
        self.assertIn("actions", r1)
        self.assertIn("metadata", r1)
        self.assertEqual(r1["message"], r1["answer"])
        self.assertGreaterEqual(len(r1["products"]), 1)
        # No duplicated table, prices, or product titles inside message text when cards are shown
        self.assertNotIn("|---", r1["message"])
        self.assertNotIn("₹", r1["message"])
        for prod in r1["products"]:
            self.assertNotIn(prod["title"], r1["message"])

        # Case 2: "Tell me about this rug."
        first_id = r1["products"][0]["id"]
        first_title = r1["products"][0]["title"]
        r2 = run_consultant_turn(
            sid,
            "Tell me about this rug.",
            selected_product_id=first_id,
            allow_llm_synthesis=False,
        )
        self.assertEqual(r2["intent"], "product_detail")
        self.assertEqual(r2["products"], [])
        self.assertIn(first_title, r2["message"])
        self.assertIn("### ", r2["message"])
        self.assertIn("**Available Sizes & Price:**", r2["message"])
        self.assertNotIn("Hand-Knotted Hand-Knotted", r2["message"])

        # Case 3: "What is your delivery policy?"
        r3 = run_consultant_turn(
            sid,
            "What is your delivery policy?",
            allow_llm_synthesis=False,
        )
        self.assertEqual(r3["intent"], "brand_rag")
        self.assertEqual(r3["products"], [])
        self.assertIn("## ", r3["message"])
        self.assertIn("7–14 days", r3["message"])
        self.assertIn("2+ months", r3["message"])

        # Case 4: "Tell me about Safina Carpets."
        r4 = run_consultant_turn(
            sid,
            "Tell me about Safina Carpets.",
            allow_llm_synthesis=False,
        )
        self.assertEqual(r4["intent"], "brand_rag")
        self.assertEqual(r4["products"], [])
        self.assertIn("### About Safina Carpets", r4["message"])
        self.assertIn("1970", r4["message"])
        self.assertIn("Sayeed Beg", r4["message"])
        self.assertNotIn("leading global brand", r4["message"].lower())

        # Case 5: "Show me more rugs."
        r5 = run_consultant_turn(
            sid,
            "Show me more rugs.",
            allow_llm_synthesis=False,
        )
        self.assertGreaterEqual(len(r5["products"]), 1)
        self.assertNotIn("|---", r5["message"])
        self.assertNotIn("₹", r5["message"])
        for prod in r5["products"]:
            self.assertNotIn(prod["title"], r5["message"])

        # Case 6: "Compare these two rugs."
        r6 = run_consultant_turn(
            sid,
            "Compare these two rugs.",
            allow_llm_synthesis=False,
        )
        self.assertEqual(r6["intent"], "compare")
        self.assertEqual(r6["products"], [])
        self.assertGreaterEqual(len(r6["comparison"]["items"]), 2)
        self.assertIn("| Feature |", r6["message"])
        self.assertIn("| --- |", r6["message"])

    def test_off_topic_general_knowledge_refusal(self):
        set_catalog_override(self.dataset["catalog"])
        sid = "off_topic_guard_suite"
        memory_store.clear_session(sid)

        # Fresh session off-topic queries (even with allow_llm_synthesis=True, deterministic guard blocks LLM trivia)
        r_taj = run_consultant_turn(sid, "where taj mahal located", allow_llm_synthesis=True)
        self.assertEqual(r_taj["intent"], "off_topic")
        self.assertEqual(r_taj["tools_used"], [])
        self.assertEqual(r_taj["products"], [])
        self.assertNotIn("agra", r_taj["message"].lower())
        self.assertIn("safina carpets", r_taj["message"].lower())

        r_pm = run_consultant_turn(sid, "who is the PM of india ?", allow_llm_synthesis=True)
        self.assertEqual(r_pm["intent"], "off_topic")
        self.assertEqual(r_pm["tools_used"], [])
        self.assertEqual(r_pm["products"], [])
        self.assertNotIn("modi", r_pm["message"].lower())

        # Active shopping session with prior context must still reject off-topic questions & retain preferences
        r_shop = run_consultant_turn(sid, "Show me 8x10 traditional rugs.", allow_llm_synthesis=False)
        self.assertGreaterEqual(len(r_shop["products"]), 1)

        r_taj_ctx = run_consultant_turn(sid, "where taj mahal located", allow_llm_synthesis=True)
        self.assertEqual(r_taj_ctx["intent"], "off_topic")
        self.assertEqual(r_taj_ctx["tools_used"], [])
        self.assertEqual(r_taj_ctx["products"], [])
        self.assertEqual(r_taj_ctx["active_preferences"]["requested_size"], "8x10 ft")
        self.assertIn("Traditional", r_taj_ctx["active_preferences"]["preferred_styles"])


if __name__ == "__main__":
    unittest.main()
