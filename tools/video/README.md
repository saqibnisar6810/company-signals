# AI job matcher walkthrough video

`docs/video/ai-job-matcher-walkthrough.mp4` (kept in the project files, not in git) is an animated walkthrough of
`templates/n8n/jobs-feed-ai-job-matcher.json`, made 2026-12-21 for n8n's template review.

How it was made: the template ran in n8n 2.50.15 with stand-ins for Apify (`sample-jobs.json`, fictional companies),
OpenAI (`sample-ai-scores.mjs`, fixed example scores) and Google Sheets/Gmail (`../n8n-test/google-mock.mjs`).
`make_frames.py` draws the frames from the sheet the run wrote (`/tmp/gmock/sheet.json`), and ffmpeg joins them
with 0.6 s fades into a 1920x1080 MP4. There was no browser in the build environment, so it is not a screen recording.
The video labels the jobs and scores as samples.
