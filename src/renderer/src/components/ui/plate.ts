/** The plate (style guide, "Over a picture"): what a theme draws sits on the
 *  page's color wherever it lies over something the theme has no say in (a
 *  picture, a video, the veil behind the Lightbox), so that the colors it
 *  picked for the page still hold.
 *
 *  This is the box for a group of controls or a line of text; the caller
 *  adds the padding. `plate` alone (index.css) gives the color to a thing
 *  that has its shape already, and a Glass button brings its own plate
 *  (`glass` on `Button`). Buttons inside a plate stay `glass` and leave
 *  their own out. */
export const PLATE_BOX = 'plate input-shape border-transparent'
