from unittest import TestCase

from servers.socket import sanitize_chat_payload


class SocketChatTests(TestCase):
    def test_valid_preset_chat_payload(self) -> None:
        clean = sanitize_chat_payload(
            {
                "matchId": 5,
                "playerId": 2,
                "senderName": "Aaron",
                "preset": "chatNicePlay",
                "text": "",
            }
        )
        self.assertIsNotNone(clean)
        assert clean is not None
        self.assertEqual(5, clean["matchId"])
        self.assertEqual(2, clean["playerId"])
        self.assertEqual("chatNicePlay", clean["preset"])

    def test_clamps_long_text_and_rejects_empty(self) -> None:
        long_text = "x" * 120
        clean = sanitize_chat_payload(
            {"matchId": 1, "playerId": 0, "senderName": "p1", "text": long_text}
        )
        self.assertIsNotNone(clean)
        assert clean is not None
        self.assertEqual(60, len(clean["text"]))

        self.assertIsNone(
            sanitize_chat_payload({"matchId": 1, "playerId": 0, "text": "   "})
        )
        self.assertIsNone(sanitize_chat_payload({"matchId": -1, "playerId": 0, "text": "hi"}))
