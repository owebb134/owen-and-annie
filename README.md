# Our wedding website

A password-protected site for GitHub Pages. The text and photos are encrypted before they're published.

## Changing something

1. Edit `private/wedding.toml`. It holds the password, timeline, hotels, FAQs, photos, top picture, slideshow speed, and links.
2. Build and preview at http://localhost:8000:

       .venv\Scripts\python build.py --serve

3. Publish:

       git add -A
       git commit -m "Update site"
       git push

GitHub usually shows the change within a few minutes.

On a new computer, first run `python -m venv .venv`, then `.venv\Scripts\python -m pip install -r requirements.txt` (Python 3.11 or newer).

## Publishing for the first time

1. On GitHub, create an empty **public** repository. Its name becomes part of the web address, so you may want to keep your names out of it.
2. In this folder, run these with your own address in the fourth line:

       git init -b main
       git add -A
       git commit -m "Wedding website"
       git remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git
       git push -u origin main

3. In the repository, go to **Settings > Pages**. Choose **Deploy from a branch**, then **main** and **/docs**, and save.

Git commits publicly show the name and email in your git settings. GitHub offers a private "noreply" address under **Settings > Emails**; set it with `git config user.email "..."` before your first commit.

## Turning on RSVPs

1. Follow the steps at the top of `private/create-rsvp-form.gs`. It creates the Google Form and its linked Google Sheet in your account.
2. Paste the form link into `form_url` in `private/wedding.toml`, then build and publish.
3. Send a test RSVP from a private browser window, check that it reaches the sheet, then delete it.

## Privacy

- `private/`, `photos/`, `pencil-style/`, `info.txt`, and `font.webp` are ignored by git and stay on this computer. **Back them up somewhere private**, because GitHub won't have a copy.
- The build removes location data from photos, and stops if a name or venue appears in a public file.
- Anyone can download the encrypted files and try to guess the password, so use several words and avoid names and dates.
- Changing the password protects new versions only. Older versions stay in the repository's history and still open with the old password.
- The page asks search engines not to list it. Reputable ones comply.

## What's here

| Path | What it is |
|---|---|
| `private/wedding.toml` | Everything you'd normally edit |
| `src/` | Page design and behavior |
| `build.py` | Encrypts your content and writes `docs/` |
| `docs/` | The finished site (don't edit by hand) |
| `tools/` | Code that drew the vine |

The font is Goudy Bookletter 1911, used under the SIL Open Font License in `src/fonts/OFL.txt`.
