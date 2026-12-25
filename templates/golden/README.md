# Golden paths (ADR-0015 O7)

`_common/` holds the files every golden path adds to its Delonix template. Each
folder beside it is one template, with only what is its own:

- `golden.meta`: `memory` (the pod's limit) and `platforms` (what the image is
  built for; the other architecture is emulated on the runner).
- `check.yml`: the steps that check the project before an image is published,
  the same ones as the template's own CI except formatting, which is no reason to
  hold an image back. They go where `__CHECK_STEPS__` is.

A file here with the path of one in `_common/` wins over it.
