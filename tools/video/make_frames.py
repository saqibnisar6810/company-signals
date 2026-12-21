from PIL import Image, ImageDraw, ImageFont
import json, textwrap
W, H = 1920, 1080
F = "/usr/share/fonts/opentype/inter/Inter-{}.otf"
def font(w, s): return ImageFont.truetype(F.format(w), s)
BG = (247, 247, 251); INK = (30, 34, 53); SUB = (95, 100, 120); LINE = (205, 208, 220)
TEAL = (14, 140, 126); TEAL_BG = (220, 243, 239); ORANGE = (230, 120, 30); ORANGE_BG = (253, 236, 218)
WHITE = (255, 255, 255); GREY_BG = (236, 237, 243); RED = (190, 60, 60)
OUT = "/tmp/video/frames"
rows = json.load(open("/tmp/gmock/sheet.json"))["values"]
hdr, data = rows[0], rows[1:]
J = [dict(zip(hdr, r)) for r in data]

def base(title=None, tag=None):
    im = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, 8], fill=TEAL)
    if title:
        d.text((120, 80), title, font=font("Bold", 56), fill=INK)
    if tag:
        tw = d.textlength(tag, font=font("Medium", 26))
        d.rounded_rectangle([W - 120 - tw - 40, 88, W - 120, 138], 25, fill=GREY_BG)
        d.text((W - 120 - tw - 20, 97), tag, font=font("Medium", 26), fill=SUB)
    return im, d

def wrap(d, text, f, width):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if d.textlength(t, font=f) <= width: cur = t
        else: lines.append(cur); cur = w
    if cur: lines.append(cur)
    return lines

def caption(d, text):
    f = font("Medium", 42)
    lines = wrap(d, text, f, W - 360)
    h = 60 + 58 * len(lines)
    y0 = H - 80 - h
    d.rounded_rectangle([120, y0, W - 120, H - 80], 24, fill=INK)
    for i, l in enumerate(lines):
        d.text((180, y0 + 30 + 58 * i), l, font=f, fill=WHITE)

# ---------- node diagram ----------
NODES = [
    ("Every day at 8:00", "Schedule"), ("Your settings", "Edit Fields"),
    ("Get new jobs from Apify", "HTTP Request"), ("Prepare each job for AI", "Edit Fields"),
    ("Score job against your profile", "AI chain + OpenAI"), ("Shape rows for the sheet", "Edit Fields"),
    ("Add or update rows in Google Sheet", "Google Sheets"), ("Keep good matches", "Filter"),
    ("Build the email", "Code"), ("Email me the matches", "Gmail"),
]
# positions: row 1 nodes 0-5, row 2 nodes 6-9 (branch from 5)
BW, BH = 250, 165
POS = {}
xs = [120 + i * 285 for i in range(6)]
for i in range(6): POS[i] = (xs[i], 230)
POS[6] = (xs[5] - 285 * 0, 470)   # sheets under shape
POS[7] = (xs[4] - 0, 470)
POS[7] = (xs[2], 495); POS[8] = (xs[3], 495); POS[9] = (xs[4], 495)
POS[6] = (xs[5], 495)
EDGES = [(0,1),(1,2),(2,3),(3,4),(4,5),(5,6)]
def node_box(d, i, hl):
    x, y = POS[i]; name, kind = NODES[i]
    fill, edge = (TEAL_BG, TEAL) if hl else (WHITE, LINE)
    d.rounded_rectangle([x, y, x + BW, y + BH], 18, fill=fill, outline=edge, width=4 if hl else 2)
    f = font("SemiBold", 26)
    ls = wrap(d, name, f, BW - 30)
    for k, l in enumerate(ls[:3]):
        d.text((x + 16, y + 14 + 32 * k), l, font=f, fill=INK)
    d.text((x + 16, y + BH - 36), kind, font=font("Regular", 21), fill=SUB)
def arrow(d, a, b, color=LINE):
    d.line([a, b], fill=color, width=4)
    import math
    ang = math.atan2(b[1] - a[1], b[0] - a[0]); L = 16
    p1 = (b[0] - L * math.cos(ang - 0.5), b[1] - L * math.sin(ang - 0.5))
    p2 = (b[0] - L * math.cos(ang + 0.5), b[1] - L * math.sin(ang + 0.5))
    d.polygon([b, p1, p2], fill=color)
def diagram(d, hl=()):
    for a, b in EDGES:
        (x1, y1), (x2, y2) = POS[a], POS[b]
        if y1 == y2: arrow(d, (x1 + BW, y1 + BH // 2), (x2 - 4, y2 + BH // 2))
        else: arrow(d, (x1 + BW // 2, y1 + BH), (x2 + BW // 2, y2 - 4))
    # branch: shape -> filter (row 2, leftwards), filter -> build -> email
    sx, sy = POS[5]
    fx, fy = POS[7]
    d.line([(sx + 60, sy + BH), (sx + 60, sy + BH + 45), (fx + BW // 2, sy + BH + 45)], fill=LINE, width=4)
    arrow(d, (fx + BW // 2, sy + BH + 45), (fx + BW // 2, fy - 4))
    arrow(d, (POS[7][0] + BW, fy + BH // 2), (POS[8][0] - 4, fy + BH // 2))
    arrow(d, (POS[8][0] + BW, fy + BH // 2), (POS[9][0] - 4, fy + BH // 2))
    for i in range(len(NODES)): node_box(d, i, i in hl)

frames = []
def save(im, name, dur):
    p = f"{OUT}/{len(frames):02d}-{name}.png"; im.save(p); frames.append((p, dur))

# 1 title
im, d = base()
d.text((160, 300), "AI job matcher for n8n", font=font("Bold", 96), fill=INK)
for k, l in enumerate(wrap(d, "Score new career-site jobs against your profile, log them to Google Sheets, and email yourself the best matches.", font("Regular", 46), 1500)):
    d.text((160, 450 + 62 * k), l, font=font("Regular", 46), fill=SUB)
d.text((160, 700), "Uses: Apify Career Site Jobs Feed  ·  OpenAI  ·  Google Sheets  ·  Gmail", font=font("Medium", 34), fill=TEAL)
d.text((160, 900), "Template walkthrough", font=font("Medium", 30), fill=SUB)
save(im, "title", 6)

# 2 overview
im, d = base("The workflow at a glance", "10 nodes")
diagram(d)
caption(d, "Every morning it finds new jobs, has AI score each one against your profile, logs all of them, and emails you only the good ones.")
save(im, "overview", 8)

steps = [
    ((0, 1), "Step 1", "At 8:00 each day the schedule starts the run. Your settings holds your job titles, locations, a short profile and a score cut-off."),
    ((2,), "Step 2", "The Career Site Jobs Feed on Apify returns jobs posted on Greenhouse, Lever and Ashby career sites since the last run, with full descriptions."),
    ((3, 4), "Step 3", "Each job goes to an AI model with your profile. It returns a score from 1 to 10 and a one-line reason."),
    ((5, 6), "Step 4", "Every scored job is added to your Google Sheet. Rows match on the job link, so a job is never added twice."),
    ((7, 8, 9), "Step 5", "Jobs at or above your cut-off are sorted, best first, and sent to you in one email. No match means no email."),
]
for hl, tag, text in steps:
    im, d = base("How it works", tag); diagram(d, hl); caption(d, text); save(im, tag.lower().replace(" ", ""), 9)

# settings
im, d = base("Set it up: Your settings", "Setup 1 of 2")
fields = [("keywords", "backend engineer, platform engineer"), ("excludeKeywords", "intern, junior"),
          ("locations", "Remote"), ("maxResults", "30   (caps jobs and AI calls per run)"),
          ("profile", "Senior backend engineer, 6 years of Python, Go, PostgreSQL and AWS. Remote roles open to Europe. No gambling or crypto."),
          ("minScore", "7   (lowest score that gets emailed)"), ("emailTo", "you@example.com"),
          ("stateKey", "n8n-ai-job-matcher   (one name per search)")]
y = 175
d.rounded_rectangle([120, 165, W - 120, 790], 24, fill=WHITE, outline=LINE, width=2)
for k, v in fields:
    d.text((170, y + 16), k, font=font("SemiBold", 31), fill=TEAL)
    ls = wrap(d, v, font("Regular", 31), W - 760)
    for j, l in enumerate(ls): d.text((560, y + 16 + 40 * j), l, font=font("Regular", 31), fill=INK)
    y += 66 + 40 * (len(ls) - 1)
caption(d, "Edit these values in the Your settings node. The better your profile, the better the scores.")
save(im, "settings", 11)

# credentials
im, d = base("Set it up: connect four services", "Setup 2 of 2")
creds = [("Apify", "Header Auth credential:  Authorization = Bearer <your Apify API token>"),
         ("OpenAI", "Your API key. Or swap in another chat model node: Anthropic, Gemini, Ollama."),
         ("Google Sheets", "Connect Google and pick an empty sheet. The first run adds the header row."),
         ("Gmail", "Connect Gmail. The digest goes to the emailTo address.")]
y = 175
for name, how in creds:
    d.rounded_rectangle([120, y, W - 120, y + 125], 20, fill=WHITE, outline=LINE, width=2)
    d.text((170, y + 40), name, font=font("Bold", 40), fill=INK)
    ls = wrap(d, how, font("Regular", 33), W - 720)
    for j, l in enumerate(ls): d.text((560, y + 22 + 42 * j + (20 if len(ls) == 1 else 0)), l, font=font("Regular", 33), fill=INK)
    y += 145
caption(d, "Each node shows which credential it needs. Nothing is stored in the template itself.")
save(im, "credentials", 11)

# run counts
im, d = base("Run it once by hand", "Test run")
counts = [("Jobs found", "5"), ("Scored by AI", "5"), ("Rows in the sheet", "5"), ("Good matches", "2"), ("Emails sent", "1")]
x = 150
for k, (label, n) in enumerate(counts):
    hl = k >= 3
    d.rounded_rectangle([x, 300, x + 290, 560], 24, fill=TEAL_BG if hl else WHITE, outline=TEAL if hl else LINE, width=3)
    d.text((x + 145, 360), n, font=font("Bold", 110), fill=TEAL if hl else INK, anchor="mt")
    d.text((x + 145, 500), label, font=font("Medium", 32), fill=SUB, anchor="mt")
    if k < 4: arrow(d, (x + 300, 430), (x + 345, 430))
    x += 340
d.text((150, 620), "Sample jobs in this run.", font=font("Regular", 32), fill=SUB)
caption(d, "Click Execute workflow. In this test, 5 new jobs came back, all 5 were scored and logged, and 2 cleared the cut-off of 7.")
save(im, "run", 10)

# sheet
im, d = base("What lands in your Google Sheet", "Sample jobs, example scores")
cols = [("score", 110), ("title", 470), ("company", 270), ("location", 290), ("reason", 0)]
x0, y = 120, 190
d.rounded_rectangle([x0, y, W - 120, y + 80 + 100 * len(J)], 16, fill=WHITE, outline=LINE, width=2)
cx = x0 + 30
for c, w in cols:
    d.text((cx, y + 22), c, font=font("SemiBold", 30), fill=SUB); cx += w
y += 80
for r in J:
    good = int(r["score"]) >= 7
    if good: d.rectangle([x0 + 2, y, W - 122, y + 100], fill=TEAL_BG)
    d.line([(x0, y), (W - 120, y)], fill=LINE, width=2)
    vals = [r["score"], r["title"], r["company"], r["locations"], r["reason"]]
    cx = x0 + 30
    for (c, w), v in zip(cols, vals):
        f = font("Bold" if c == "score" else "Regular", 26)
        width = (w if w else (W - 150 - cx)) - 20
        ls = wrap(d, v, f, width)[:2]
        assert len(wrap(d, v, f, width)) <= 2, v
        for j, l in enumerate(ls): d.text((cx, y + 18 + 32 * j + (16 if len(ls) == 1 else 0)), l, font=f, fill=INK)
        cx += w
    y += 100
caption(d, "Every job is logged with its score and reason, so you can see why it was kept or skipped. Highlighted rows got emailed.")
save(im, "sheet", 12)

# email
im, d = base("The email you get", "Sample")
d.rounded_rectangle([280, 180, W - 280, 800], 24, fill=WHITE, outline=LINE, width=2)
d.text((340, 220), "Subject: 2 new job matches for you", font=font("SemiBold", 36), fill=INK)
d.text((340, 280), "New jobs from company career sites that fit your profile:", font=font("Regular", 30), fill=SUB)
y = 350
for r in [x for x in J if int(x["score"]) >= 7]:
    d.text((340, y), f'{r["score"]}/10', font=font("Bold", 40), fill=TEAL)
    d.text((480, y), f'{r["title"]} at {r["company"]}', font=font("SemiBold", 34), fill=(30, 80, 180))
    sub = r["locations"] + (f'  ·  {r["compensation"]}' if r["compensation"] else "")
    d.text((480, y + 50), sub, font=font("Regular", 28), fill=SUB)
    d.text((480, y + 90), r["reason"], font=font("Regular", 28), fill=INK)
    y += 190
caption(d, "Matches arrive in one email, best first, with the job link, pay when the company lists it, and the reason it fits.")
save(im, "email", 10)

# go live + cost
im, d = base("Turn it on", "Cost")
pts = ["Switch the workflow to Active. It runs every morning at 8:00.",
       "Apify charges $3 per 1,000 jobs returned. maxResults caps each run.",
       "The AI cost depends on your model. maxResults caps the number of calls too.",
       "Each run only returns jobs it hasn't returned before for the same stateKey."]
y = 230
for p in pts:
    d.ellipse([150, y + 14, 172, y + 36], fill=TEAL)
    for j, l in enumerate(wrap(d, p, font("Regular", 40), W - 400)): d.text((200, y + 52 * j), l, font=font("Regular", 40), fill=INK)
    y += 120
caption(d, "Covers companies whose career sites run on Greenhouse, Lever or Ashby, not every employer.")
save(im, "live", 10)

# outro
im, d = base()
d.text((160, 360), "AI job matcher for n8n", font=font("Bold", 80), fill=INK)
d.text((160, 490), "Jobs data: Career Site Jobs Feed on Apify", font=font("Medium", 44), fill=TEAL)
d.text((160, 560), "apify.com/company-signals/career-site-jobs-feed", font=font("Regular", 40), fill=SUB)
save(im, "outro", 6)

json.dump(frames, open("/tmp/video/frames.json", "w"))
print(len(frames), sum(x[1] for x in frames), "seconds")
