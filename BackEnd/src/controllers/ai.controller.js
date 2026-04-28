const aiService = require("../services/ai.service")


module.exports.getReview = async (req, res) => {

    const code = req.body.code;
    const lang = req.body.lang;

    if (!code || !lang) {
        return res.status(400).send("Prompt is required");
    }

    const response = await aiService(code,lang);


    res.send(response);

}

module.exports.voiceCommand = async (req, res) => {
    const { command, currentCode, language } = req.body;

    if (!command) {
        return res.status(400).json({ error: "Voice command is required" });
    }

    const response = await aiService.processVoiceCommand(command, currentCode, language);
    res.json(response);
}