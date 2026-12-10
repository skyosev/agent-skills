# Images in a ticket

Read this before you place or upload an image.

## Placing an image

- The text stands without the image: what was seen, where, on which build, what was expected. When removing the image leaves a gap, write the gap into the text.
- The sentence before the image says what it shows: which field, which moment, or before against after. One image per point; a pair when the change is the point.
- On a feature ticket, an existing design is linked or embedded under the sentence that says what it shows. A ticket with no design says nothing about one.
- The alt text says what the sentence before it says, so the ticket reads when the image does not load.

## Uploading

An upload needs an existing issue, so the image goes after the issue is created. For each file, finish all three calls before you prepare the next one, because the signed URL expires after about 60 seconds:

1. `prepare_attachment_upload` with the issue, the file name, the content type and the exact size in bytes.
2. `curl -X PUT --data-binary @<file> <signed URL>`, with every header that step 1 returned, as returned.
3. `create_attachment_from_upload` with the returned asset URL and a title.

Then update the body: `![<alt text>](<asset URL>)` on the line after the sentence that says what the image shows. Linear shows png, jpeg and webp as they are.

An image pasted into the chat has no file. Ask the user to save it and give its path.
