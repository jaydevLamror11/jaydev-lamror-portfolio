// Photos and videos for the collage on the Home page. To add one:
//   1. Put the file in media/
//   2. Copy a line below, then change src, title and caption.
// Use .jpg, .png or .webp photos and .mp4 or .webm videos (not iPhone .heic or .mov). A video also needs a poster: its first frame as a .jpg.
// The list plays from top to bottom, one at a time in the big tile, then starts again. The next two wait in the small tiles.
// paper is optional, for posters, screenshots and anything that must not be cropped: the colour of their edges. They are then shown whole on that colour instead of being cropped.
const MEDIA_LIST = [
  { type: "video", src: "media/jaydev-discussion.mp4", poster: "media/jaydev-discussion.jpg", title: "In discussion", caption: "A short, silent clip of me talking an idea through." },
  { type: "image", src: "media/fasalniti-team.jpg", title: "The team, with the site running", caption: "Holding up the FasalSathi × FasalNiti site on a laptop." },
  { type: "image", src: "nyaylink-field-research.jpg", title: "In an advocate’s chamber", caption: "We met practising advocates to learn how people first come to them for legal help." },
  { type: "image", src: "nyaylink-advocate-chamber.jpg", title: "The cost of a first consultation", caption: "The fee on this chamber’s wall was ₹5,500. NyayLink shows an indicative fee before anyone asks." },
  { type: "image", src: "nyaylink-team-call.jpg", paper: "#131313", title: "Building as a team", caption: "A late-night build call with the team behind NyayLink." },
  { type: "image", src: "previews/selfcheckgpt-poster.jpg", paper: "#f9f3e5", title: "Consistency Is Not Truth", caption: "Our project poster for the AIRIS Research Hackathon." },
  { type: "image", src: "construct-2-result.jpg", paper: "#f1f1f1", title: "1st place overall", caption: "From the official CONSTRUCT 2.0 results announcement." },
  { type: "image", src: "previews/airis-result.webp", paper: "#ffffff", title: "2nd place at AIRIS", caption: "The results email from the AIRIS Research Hackathon, where I led Team Who Cares." },
  { type: "image", src: "previews/fasalniti.webp", paper: "#fafbf4", title: "FasalNiti", caption: "Net-return calculator that ranks every buyer by money in hand. Farmer and buyers are sample data." },
];
