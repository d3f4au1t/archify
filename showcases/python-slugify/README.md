# Python Slugify explorer

Explore 45 tracked files and 172 functions and methods. The overview gives the seven library files their own card so the test suite leaves room for the main code. Two guided flows walk through the conversion steps.

[Download the explorer](python-slugify.html?raw=1) and open the HTML file in a browser to use the interactive map.

![Overview with the slugify library, tests, tools, and docs in distinct colors](overview-desktop.jpg)

Scroll into a folder to see its files, then zoom into a file to follow its call chains. Files keep their source names and sit inside the folder outline. Methods are grouped inside the file, with call chains running down the map on narrow screens and across it on wider screens.

[Narrow folder map](folders-narrow.jpg) · [Narrow method map](methods-narrow.jpg)

Click a method to highlight its callers and callees. Open **Details**, then choose **Fit connections** to arrange the immediate neighbors. **Back to map** returns to the folder and file view.

[Desktop connection view](connections-desktop.jpg) · [Narrow connection view](connections-narrow.jpg)

The tinted cards, dot grid, and open space between connections draw from the original [Archify Classic example](https://github.com/tt-a1i/archify/blob/11b0d6031853bdae89eed57e7979aabbf0034097/archify/examples/web-app-rendered.html).

<details>
<summary>Original Archify reference</summary>

![Original Classic architecture styling](original-archify-reference.jpg)

</details>

Source: [un33k/python-slugify](https://github.com/un33k/python-slugify/tree/4b6b5b42f050f1ce96899e015247d5e3901cc433), pinned to `4b6b5b42f050f1ce96899e015247d5e3901cc433`. Embedded source retains its [MIT license](SOURCE-LICENSE.txt).

The editable index, source notes, and verification receipts are included alongside the HTML. Static analysis resolves 64 of 979 call sites; external and cross-file Python calls remain unresolved. The project was not executed.

To rebuild from the Archify repository root, with the source checkout at the pinned revision:

```sh
python3 archify/scripts/build-repository-explorer.py /path/to/python-slugify /tmp/python-slugify.html --revision 4b6b5b42f050f1ce96899e015247d5e3901cc433 --notes showcases/python-slugify/notes.json
```
