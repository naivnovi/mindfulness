# Mindfulness

A simple meditation website with two parts:

1. **Meditation timer.** Set how long you sit and how often a gong or bell sounds, so you always know where you are in your meditation. A timeline shows each bell, and it fills in as the bells ring.
2. **Guided meditations.** Visitors can listen on the page or download the audio to their phone.

It is a plain static site (HTML, CSS and JavaScript) with nothing to install or build.

## Adding your meditation audios

1. Put your audio files in the `audio/` folder. MP3 works on every device.
2. Open `meditations.js` and add one entry for each file:

```js
{
  title: "Body scan",
  description: "Slowly move your attention from feet to head.",
  duration: "15 min",
  file: "audio/body-scan.mp3"
},
```

3. Delete the sample entry, and the file `audio/sample-three-bells.mp3`, once you have your own audios.

## Timer settings

| Setting      | What it does                                                    |
|--------------|-----------------------------------------------------------------|
| Duration     | Length of the meditation in minutes                             |
| Bell every   | Interval bell, e.g. every 5 minutes (0 = only start and end)    |
| Settling in  | Seconds to get comfortable before the first bell                |
| Sound        | Gong, singing bowl or small bell (try it with "Listen")         |
| Strikes      | How many times the bell rings at the start, at intervals and at the end |

The sounds are generated in the browser, so there are no sound files to manage. Settings are remembered on each device.
While the timer runs, the page keeps the screen awake on browsers that support it. On iPhone, the silent switch mutes web audio.

## Try it locally

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Publishing for free with GitHub Pages

In the repository on GitHub, go to **Settings → Pages**, choose **Deploy from a branch**, then select the branch and the `/ (root)` folder. The site will be live at `https://<your-username>.github.io/mindfulness/`.
