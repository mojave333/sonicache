cask "sonicache" do
  arch arm: "arm64", intel: "x64"

  version "1.0.0"
  sha256 arm:   "bf823d94992bb8f64f704d17f890205763b1753530c2d79532c448c8ce11d3d0",
         intel: "85eb296a869ebd469bfd1fa8cc625b6814ba359842e8ba199f51e3b13ea5568d"

  url "https://github.com/mojave333/sonicache/releases/download/v#{version}/Sonicache-v#{version}-macos-#{arch}.dmg"
  name "Sonicache"
  desc "Music downloader, library and player"
  homepage "https://github.com/mojave333/sonicache"

  livecheck do
    url :url
    strategy :github_latest
  end

  app "Sonicache.app"
  binary "#{appdir}/Sonicache.app/Contents/MacOS/Sonicache-cli", target: "sonicache"

  zap trash: [
    "~/.sonicache.json",
    "~/Library/Application Support/Sonicache",
  ]

  caveats <<~EOS
    Sonicache is not signed by Apple, so macOS refuses to open it the first time.
    Either right-click Sonicache in Applications and choose Open, or run:
      xattr -dr com.apple.quarantine /Applications/Sonicache.app
  EOS
end
