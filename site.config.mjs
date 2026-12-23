// Settings for the whole site. Change values here, then run:  npm run build
export default {
  name: "nocostpdfedit",

  // Your live address, with https:// and no slash at the end. Example: "https://nocostpdfedit.com"
  // Needed for sitemap.xml and for the links that search engines read.
  url: "https://nocostpdfedit.com",

  // Shown on the Privacy page so people can reach you. Leave empty to show no address.
  contactEmail: "support@nocostpdfedit.com",

  // AdSense. Leave "client" empty until Google approves the site: no ad code loads at all.
  // client looks like "ca-pub-1234567890123456". Each slot value is the number of an ad unit you make in AdSense.
  ads: {
    client: "ca-pub-6169331047791232",
    slots: {
      top: "",            // banner under the header (728x90 on desktop, 320x100 on phones)
      side: "",           // tall unit in the right column of tool pages (300x600, desktop only)
      inline: "",         // responsive unit between the tool and the help text
      "editor-rail": "",  // editor, right edge (160x600, wide screens only)
      "editor-foot": "",  // editor, bottom strip (320x50, narrow screens only)
    },
  },
};
