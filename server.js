import express from "express";
import multer from "multer";
import ffmpeg from "fluent-ffmpeg";
import fs from "fs";
import OpenAI from "openai";
import gTTS from "google-tts-api";
import translate from "google-translate-api";

const app = express();
const upload = multer({ dest: "uploads/" });
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

app.use(express.static("public"));

// Step 1: Upload video
app.post("/dub", upload.single("video"), async (req, res) => {
  const videoPath = req.file.path;
  const audioPath = "uploads/audio.wav";
  const dubbedAudio = "uploads/dubbed.mp3";
  const outputVideo = `outputs/dubbed-${Date.now()}.mp4`;

  try {
    // Step 2: Extract original audio
    await new Promise((resolve, reject) => {
      ffmpeg(videoPath)
        .noVideo()
        .save(audioPath)
        .on("end", resolve)
        .on("error", reject);
    });

    // Step 3: Transcribe with Whisper
    const transcript = await openai.audio.transcriptions.create({
      file: fs.createReadStream(audioPath),
      model: "whisper-1"
    });

    let sourceLang = /[اآء-ی]/.test(transcript.text) ? "ur" : "en";
    let targetLang = sourceLang === "ur" ? "en" : "ur";

    // Step 4: Translate
    const translated = await translate(transcript.text, { to: targetLang });

    // Step 5: Generate dubbed audio
    const url = gTTS.getAudioUrl(translated.text, { lang: targetLang });
    const audioStream = await fetch(url);
    const buffer = Buffer.from(await audioStream.arrayBuffer());
    fs.writeFileSync(dubbedAudio, buffer);

    // Step 6: Merge dubbed audio with original video
    await new Promise((resolve, reject) => {
      ffmpeg(videoPath)
        .addInput(dubbedAudio)
        .outputOptions("-c:v copy -map 0:v:0 -map 1:a:0")
        .save(outputVideo)
        .on("end", resolve)
        .on("error", reject);
    });

    res.json({ dubbedVideo: outputVideo });
  } catch (err) {
    console.error(err);
    res.status(500).send("Dubbing failed");
  }
});

app.listen(3000, () => console.log("Server running on http://localhost:3000"));
