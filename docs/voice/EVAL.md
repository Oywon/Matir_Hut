# Bengali voice evaluation

On 21 December 2026 the browser parser and the independent Python test parser agreed with all 148 expected results in [the shared corpus](../../tests/fixtures/bn_numbers.json). These are synthetic text cases, including expected rejections. Run `npm test` at the repository root and `python -m pytest tests/test_voice_numbers.py` in backend.

The command test checks a quantity and ambiguous rate and rejects unsupported actions. The mobile browser test enters “বিক্রি লিখো ৩ টন ২৮ টাকা”, checks 3,000 kg and an explicit choice between total and per kg, chooses a buyer, and observes zero sale requests until manual confirmation. The confirmed offline job syncs once. The API rejects voice-labelled account, moderation and confirmation writes. Browser speech recognition requires consent. The keyboard and buttons also work without the microphone. The app does not receive audio.

## Field validation pending

No microphone or real speaker was used. No recognition accuracy is claimed. Keep dictation labelled beta. With informed consent, test at least 50 utterances across five or more speakers on phones in quiet and market conditions. Cover the five commands, district accents, decimal and mixed units, ambiguous prices, unsupported instructions, denial of microphone permission and network loss. Record anonymised expected and observed intent, kg, price, correction and final action. Do not retain recordings, contacts or names. Report exact-match accuracy by command and ambient condition and all false submissions. Stop if any action commits without a tap.
