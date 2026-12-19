# Blog Viewer

This project is a small web app that shows blog posts.
It loads post data from a Google Apps Script endpoint and renders the markdown in the browser.
The backend source code is available here: [https://github.com/freddiefujiwara/blog-gas](https://github.com/freddiefujiwara/blog-gas)

You can visit the blog home here: [https://freddiefujiwara.com/blog/](https://freddiefujiwara.com/blog/)

## How it works

- The app is built with **Vue 3** and **Vite**.
- It uses **Vue Router** to handle different pages and blog post URLs.
- When you open the page, it gets a list of all blog posts.
- It finds which post to show by looking at the URL.
- It fetches the post content and turns the markdown text into HTML using the **marked** library.
- It has a special `404.html` file. This helps the blog work correctly when hosted on GitHub Pages.

## Guide for Beginners: Make Your Own Blog

This guide is for people who are new to GitHub.
It explains everything step by step, in simple words.
If you follow this guide, you can make your own blog for free.
You do not need a server.

### What you will make

Your blog has two parts:

1. **The back side (the "backend")**: A Google Apps Script project.
   It reads your Google Docs and sends the text to the web page.
   The backend project is here: [blog-gas](https://github.com/freddiefujiwara/blog-gas)
2. **The front side (this project)**: A web page.
   It gets the text from the back side and shows it as a blog.

You write blog posts in Google Docs. You do not write HTML.

### What you need

- A Google account (for Google Drive, Google Docs, and Apps Script)
- A GitHub account (for the web page)
- A computer with a web browser

Both accounts are free.

### Step 1: Make a GitHub account

1. Open [https://github.com](https://github.com) in your browser.
2. Click **Sign up**.
3. Write your email address, and click **Continue**.
4. Make a password, and click **Continue**.
5. Choose a username. This name is part of your blog address.
   Example: if your username is `taro`, your blog address will have `taro` in it.
   Use only small letters, numbers, and `-`.
6. Answer the simple questions on the screen, and click **Create account**.
7. GitHub sends you an email with a number (a code).
   Write the number on the GitHub page. Now your account is ready.

### Step 2: Set up the back side first

The back side sends your Docs to the web page, so set it up first.
All the steps for the back side are in the backend README.
This guide does not repeat them.

Follow the **Setup** section here:
[blog-gas README — Setup](https://github.com/freddiefujiwara/blog-gas#setup)

At the end of that setup, you get your Web App URL.
It is a long web address (URL).
It looks like this:

```
https://script.google.com/macros/s/xxxxx/exec
```

Copy it and keep it in a safe place. You need it in Step 4.

### Step 3: Make your own copy of this project

This project is saved on GitHub in a place called a "repository".
You need your own copy, so you can change the settings.

1. Open this repository's page on GitHub.
2. Click the **Fork** button (near the top right of the page).
   "Fork" means "make my own copy".
3. Click **Create fork**.
4. Now you have the same project in your account.
   The address looks like this: `https://github.com/YOUR-USERNAME/blog`

You can change files in your copy on the GitHub website.
To change a file: open the file, click the pencil icon (**Edit**),
make your change, and click **Commit changes**.
"Commit" means "save the change".

### Step 4: Change the settings in your copy

You need to change a few things. All of them are your own information.

1. **Your back side address**
   - Open the file `src/constants.js`.
   - Find the long address that starts with `https://script.google.com/macros/s/`.
   - Change it to your Web App URL from Step 2.
2. **Your blog name and links**
   - Open the file `src/App.vue`.
   - Change the site name, the menu links, and the links at the bottom
     of the page (the "footer") to yours.
   - Open the files `index.html` and `404.html`.
   - Change the title and the web address in them to yours.
3. **Your blog address (the last part)**
   - Open the file `vite.config.js`.
   - There is a line: `base: '/blog/'`.
   - `/blog/` is the last part of the blog address.
   - If your blog address is `https://YOUR-USERNAME.github.io/blog/`,
     do not change this line.
   - If you use a different last part, change `/blog/` to your part.

### Step 5: Turn on GitHub Pages

GitHub Pages shows your web page on the internet. It is free.

This project has an automatic system (in the folder `.github/workflows`).
When you save a change in the `main` branch, the system builds your web page
and puts it on a special branch called `gh-pages`.
You only need to allow GitHub Pages to show that branch.

1. In your repository, click **Settings** (at the top of the page).
2. On the left side, click **Pages**.
3. Find **Build and deployment**. Under **Source**, choose **Deploy from a branch**.
4. Under **Branch**, choose **gh-pages** and **/ (root)**, and click **Save**.
   Note: The `gh-pages` branch is made by the automatic system.
   If you cannot see `gh-pages`, wait for the first run to finish
   (see Step 6), and then try again.
5. After a few minutes, your blog is on the internet at:
   `https://YOUR-USERNAME.github.io/blog/`

### Step 6: Check the automatic system

1. In your repository, click **Actions** (at the top of the page).
2. You can see a list of runs. A green check mark means "OK".
   A red X means "there is a problem".
3. The first run starts when you change a file in Step 4.
   Wait until you see the green check mark.

### Step 7: Write your first post

1. Make a new Google Doc in the folder you made in the back side setup.
2. The name of the Doc is the title of the post. Write your text in the Doc.
3. Wait about 10 minutes. The blog checks for new posts every few minutes.
4. Open your blog address. Your post is there.

### If something is wrong

- **The page is white (empty)**: Check the address in `src/constants.js` (Step 4).
  It must be your Web App URL from Step 2.
- **The posts do not show**: In the back side, check the deploy setting.
  "Who has access" must be **Anyone**. See the backend README.
- **Your change does not show on the blog**: Wait a few minutes,
  and check the **Actions** page (Step 6) for a green check mark.
- **The address is "404 Not Found"**: Check the GitHub Pages setting (Step 5)
  and the `base:` line in `vite.config.js` (Step 4).

### Words in this guide

- **Repository**: A place on GitHub that saves a project and its files.
- **Fork**: To make your own copy of a project.
- **Commit**: To save a change to a file.
- **Branch**: A copy of the files for a special use. `main` is the normal one.
- **Deploy**: To put a web page on the internet.
- **URL**: A web address.

## WebMCP tools

The blog registers read-only [WebMCP](https://developer.chrome.com/docs/ai/webmcp) tools, so an AI agent in the browser can search and read posts without clicking through the pages. The tools use the same public data the pages use (the titles list, the article shells, and the blog-gas API). They write nothing.

| Tool | Returns |
| --- | --- |
| `search_posts` | Posts (id, title, tags, URL), newest first. Filters: `query` (words in the title), `tag`, `lang` (`ja`, `en`, `zh`), `limit` (default 20, max 100) |
| `get_post` | One post by `id`: title, tags, URL and its Markdown (cut at `max_chars`, default 8,000) |
| `list_tags` | Every tag with its number of posts and its tag page URL |
| `get_current_page` | Which page is open now: home, a post (with its id) or a tag page |

When `lang` is left out, the tools use the language of the open page.

On the staging blog, two more tools act as the signed-in owner (the Google sign-in; a visitor's `#share=` link never counts). They use the same blog-gas actions as the "この記事だけ共有" dialog:

| Tool | Does |
| --- | --- |
| `get_article_share_status` | Whether a post (`id`, default: the open post) has a one-article share link, and until when. The link itself is never returned |
| `stop_article_share` | Stops a post's one-article share link, like "共有を停止". Everyone who has the link loses it, so the tool is marked `destructiveHint` |

They answer only while the page is signed in. Right before each request, and again before answering, a tool checks that the session is still the one saved on this device. After a sign-out or a new sign-in, or when the backend says the session has expired, the tool writes nothing to the screen and returns `{ "error": "..." }`. Production builds do not register them. Making a new share link is left to the screen, because the only result would be the link itself, which the tools never return.

The code is in `src/webmcp.js` (shared helper), `src/webmcpTools.js` and `src/webmcpWriteTools.js`.
WebMCP is a Chrome origin trial. It works when the WebMCP flag is on in Chrome or after an origin-trial token is added. Other browsers ignore it.

## Source Code (src folder)

Here is a simple explanation of the files inside the `src` folder:

### Folders

- **components/**: This folder contains the small pieces of the website.
  - `ArticleContent.vue`: Shows the title and the main text of a blog post.
  - `NavigationLinks.vue`: Shows the buttons to go to the previous or next post.
  - `StatusMessage.vue`: Shows messages like "Loading..." or error messages.
- **composables/**: This folder contains the logic for the app.
  - `useBlog.js`: Manages the blog data, handles loading, and manages errors.
  - `useRSS.js`: Gets the RSS feed data for the RSS link and copy button.
- **pages/**: This folder contains the main pages of the app.
  - `BlogView.vue`: The main page that displays the blog post and navigation.
- **services/**: This folder handles talking to the internet.
  - `api.js`: Functions to fetch data from the Google Apps Script server.

### Files

- `App.vue`: The main container of the app that shows the site title and the current page.
- `router.js`: Defines the web addresses (routes) for the app.
- `articleNavigation.js`: A helper to decide which post is "next" or "previous".
- `constants.js`: Stores fixed values, like the API address.
- `main.js`: The starting point that starts the Vue app.
- `webmcp.js`, `webmcpTools.js` and `webmcpWriteTools.js`: The WebMCP tools for AI agents (see above).
- `style.css`: Defines how the website looks (colors, fonts, etc.).

## Scripts

- `npm install`: Installs the tools needed for the project.
- `npm run dev`: Starts the website on your computer for development.
- `npm run build`: Prepares the website for the internet.
- `npm run preview`: Lets you check the final build on your computer.
- `npm test`: Runs the automated tests to make sure everything works.

### Share one staging draft

In a Japanese article detail on staging, a signed-in owner can select
`この記事だけ共有` in the staging banner. Create and copy the
seven-day link, or stop sharing from the same dialog. The secure preview
shows the version at issue time; creating a replacement link invalidates the
previous one. It does not share the original Google Doc or issue a staging
site session. For safety, the standalone reader preserves the article's
table of contents and inline images but removes links to other pages and
external media.

The companion staging `blog-gas` must have
`ARTICLE_SHARE_ENABLED=1`. The production build does not include the
standalone share entry point.
