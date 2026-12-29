// ============================================================================
// OmniDeck Studio — Controlled Native libprojectM 4.x Host
// Renders MilkDrop / projectM presets at native GPU speed with full remote
// Winamp-style control over line-delimited JSON stdin/stdout.
// ============================================================================

#include <SDL2/SDL.h>
#include <SDL2/SDL_opengl.h>

#include <projectM-4/projectM.h>
#include <projectM-4/playlist.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <mutex>
#include <queue>
#include <string>
#include <thread>
#include <vector>

namespace {

std::string jsonEscape(const std::string& s) {
  std::string out;
  out.reserve(s.size() + 8);
  for (unsigned char c : s) {
    switch (c) {
      case '"':  out += "\\\""; break;
      case '\\': out += "\\\\"; break;
      case '\b': out += "\\b"; break;
      case '\f': out += "\\f"; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      case '\t': out += "\\t"; break;
      default:
        if (c < 0x20) {
          char buf[8];
          std::snprintf(buf, sizeof(buf), "\\u%04x", c);
          out += buf;
        } else {
          out.push_back(static_cast<char>(c));
        }
    }
  }
  return out;
}

std::string baseNameNoExt(const std::string& path) {
  size_t slash = path.find_last_of("/\\");
  std::string name = (slash == std::string::npos) ? path : path.substr(slash + 1);
  if (name.size() > 5 && name.substr(name.size() - 5) == ".milk") {
    name.resize(name.size() - 5);
  }
  return name;
}

// Lightweight JSON field extractors for flat command objects
bool extractJsonString(const std::string& json, const std::string& key, std::string& out) {
  std::string pat = "\"" + key + "\"";
  size_t pos = json.find(pat);
  if (pos == std::string::npos) return false;
  pos = json.find(':', pos + pat.size());
  if (pos == std::string::npos) return false;
  pos = json.find('"', pos + 1);
  if (pos == std::string::npos) return false;
  ++pos;
  std::string res;
  while (pos < json.size()) {
    char c = json[pos++];
    if (c == '\\' && pos < json.size()) {
      char n = json[pos++];
      switch (n) {
        case '"':  res.push_back('"'); break;
        case '\\': res.push_back('\\'); break;
        case '/':  res.push_back('/'); break;
        case 'n':  res.push_back('\n'); break;
        case 'r':  res.push_back('\r'); break;
        case 't':  res.push_back('\t'); break;
        default:   res.push_back(n); break;
      }
    } else if (c == '"') {
      out = res;
      return true;
    } else {
      res.push_back(c);
    }
  }
  return false;
}

bool extractJsonBool(const std::string& json, const std::string& key, bool& out) {
  std::string pat = "\"" + key + "\"";
  size_t pos = json.find(pat);
  if (pos == std::string::npos) return false;
  pos = json.find(':', pos + pat.size());
  if (pos == std::string::npos) return false;
  ++pos;
  while (pos < json.size() && (json[pos] == ' ' || json[pos] == '\t')) ++pos;
  if (json.compare(pos, 4, "true") == 0) { out = true; return true; }
  if (json.compare(pos, 5, "false") == 0) { out = false; return true; }
  return false;
}

bool extractJsonNumber(const std::string& json, const std::string& key, double& out) {
  std::string pat = "\"" + key + "\"";
  size_t pos = json.find(pat);
  if (pos == std::string::npos) return false;
  pos = json.find(':', pos + pat.size());
  if (pos == std::string::npos) return false;
  ++pos;
  while (pos < json.size() && (json[pos] == ' ' || json[pos] == '\t')) ++pos;
  char* endPtr = nullptr;
  double val = std::strtod(json.c_str() + pos, &endPtr);
  if (endPtr == json.c_str() + pos) return false;
  out = val;
  return true;
}

struct HostState {
  SDL_Window* window = nullptr;
  SDL_GLContext glCtx = nullptr;
  SDL_AudioDeviceID audioDev = 0;
  projectm_handle pm = nullptr;
  projectm_playlist_handle pl = nullptr;

  std::string presetDir;
  std::string textureDir;
  std::string currentPresetPath;
  std::string currentPresetName;
  std::string trackTitle;
  uint32_t currentIndex = 0;
  bool fullscreen = false;
  int targetFps = 60;

  std::mutex pcmMutex;
  std::vector<float> pcmQueue;

  std::mutex cmdMutex;
  std::queue<std::string> cmdQueue;
  std::atomic<bool> running{true};
};

void updateWindowTitle(HostState& st) {
  if (!st.window) return;
  std::string title = "OmniDeck projectM";
  if (!st.trackTitle.empty()) title += " — " + st.trackTitle;
  if (!st.currentPresetName.empty()) title += " [" + st.currentPresetName + "]";
  if (st.pm && projectm_get_preset_locked(st.pm)) title += " [LOCKED]";
  SDL_SetWindowTitle(st.window, title.c_str());
}

void emitState(HostState& st) {
  if (!st.pm || !st.pl) return;
  uint32_t total = projectm_playlist_size(st.pl);
  bool locked = projectm_get_preset_locked(st.pm);
  bool shuffle = projectm_playlist_get_shuffle(st.pl);
  float beatSens = projectm_get_beat_sensitivity(st.pm);
  double presetDur = projectm_get_preset_duration(st.pm);
  double softCut = projectm_get_soft_cut_duration(st.pm);
  bool hardCutEn = projectm_get_hard_cut_enabled(st.pm);

  std::printf(
    "{\"event\":\"state\",\"presetPath\":\"%s\",\"presetName\":\"%s\",\"index\":%u,\"total\":%u,"
    "\"locked\":%s,\"shuffle\":%s,\"fullscreen\":%s,\"beatSensitivity\":%.3f,"
    "\"presetDuration\":%.2f,\"softCutDuration\":%.2f,\"hardCutEnabled\":%s}\n",
    jsonEscape(st.currentPresetPath).c_str(),
    jsonEscape(st.currentPresetName).c_str(),
    st.currentIndex,
    total,
    locked ? "true" : "false",
    shuffle ? "true" : "false",
    st.fullscreen ? "true" : "false",
    beatSens,
    presetDur,
    softCut,
    hardCutEn ? "true" : "false"
  );
  std::fflush(stdout);
}

void onPresetSwitched(bool /*isHardCut*/, unsigned int index, void* userData) {
  auto* st = static_cast<HostState*>(userData);
  if (!st || !st->pl) return;
  st->currentIndex = index;
  char* rawPath = projectm_playlist_item(st->pl, index);
  if (rawPath) {
    st->currentPresetPath = rawPath;
    st->currentPresetName = baseNameNoExt(st->currentPresetPath);
    projectm_playlist_free_string(rawPath);
  }
  updateWindowTitle(*st);
  emitState(*st);
}

void sdlAudioCaptureCb(void* userData, Uint8* stream, int len) {
  auto* st = static_cast<HostState*>(userData);
  if (!st || !stream || len <= 0) return;
  size_t count = static_cast<size_t>(len) / sizeof(float);
  const auto* samples = reinterpret_cast<const float*>(stream);
  std::lock_guard<std::mutex> lk(st->pcmMutex);
  if (st->pcmQueue.size() > 16384) {
    st->pcmQueue.erase(st->pcmQueue.begin(), st->pcmQueue.begin() + 8192);
  }
  st->pcmQueue.insert(st->pcmQueue.end(), samples, samples + count);
}

void setFullscreen(HostState& st, bool enable) {
  if (!st.window) return;
  st.fullscreen = enable;
  SDL_SetWindowFullscreen(st.window, enable ? SDL_WINDOW_FULLSCREEN_DESKTOP : 0);
  int dw = 0, dh = 0;
  SDL_GL_GetDrawableSize(st.window, &dw, &dh);
  if (st.pm && dw > 0 && dh > 0) projectm_set_window_size(st.pm, dw, dh);
  emitState(st);
}

void handleCommand(HostState& st, const std::string& line) {
  std::string cmd;
  if (!extractJsonString(line, "cmd", cmd)) return;

  bool hardCut = false;
  extractJsonBool(line, "hardCut", hardCut);

  if (cmd == "next") {
    projectm_playlist_play_next(st.pl, hardCut);
  } else if (cmd == "prev") {
    projectm_playlist_play_previous(st.pl, hardCut);
  } else if (cmd == "last") {
    projectm_playlist_play_last(st.pl, hardCut);
  } else if (cmd == "load") {
    std::string path;
    if (extractJsonString(line, "path", path) && !path.empty()) {
      projectm_load_preset_file(st.pm, path.c_str(), !hardCut);
      st.currentPresetPath = path;
      st.currentPresetName = baseNameNoExt(path);
      updateWindowTitle(st);
      emitState(st);
    }
  } else if (cmd == "lock") {
    bool val = !projectm_get_preset_locked(st.pm);
    extractJsonBool(line, "value", val);
    projectm_set_preset_locked(st.pm, val);
    updateWindowTitle(st);
    emitState(st);
  } else if (cmd == "shuffle") {
    bool val = !projectm_playlist_get_shuffle(st.pl);
    extractJsonBool(line, "value", val);
    projectm_playlist_set_shuffle(st.pl, val);
    emitState(st);
  } else if (cmd == "duration") {
    double sec = 30.0;
    if (extractJsonNumber(line, "seconds", sec)) {
      projectm_set_preset_duration(st.pm, std::max(3.0, std::min(600.0, sec)));
      emitState(st);
    }
  } else if (cmd == "softCut") {
    double sec = 3.0;
    if (extractJsonNumber(line, "seconds", sec)) {
      projectm_set_soft_cut_duration(st.pm, std::max(0.0, std::min(20.0, sec)));
      emitState(st);
    }
  } else if (cmd == "hardCutEnabled") {
    bool val = false;
    if (extractJsonBool(line, "value", val)) {
      projectm_set_hard_cut_enabled(st.pm, val);
      emitState(st);
    }
  } else if (cmd == "beatSensitivity") {
    double val = 1.0;
    if (extractJsonNumber(line, "value", val)) {
      projectm_set_beat_sensitivity(st.pm, static_cast<float>(std::max(0.1, std::min(5.0, val))));
      emitState(st);
    }
  } else if (cmd == "fullscreen") {
    bool val = !st.fullscreen;
    extractJsonBool(line, "value", val);
    setFullscreen(st, val);
  } else if (cmd == "title") {
    std::string txt;
    if (extractJsonString(line, "text", txt)) {
      st.trackTitle = txt;
      updateWindowTitle(st);
    }
  } else if (cmd == "state") {
    emitState(st);
  } else if (cmd == "quit") {
    st.running = false;
  }
}

} // namespace

int main(int argc, char** argv) {
  HostState st;
  int winW = 1280;
  int winH = 720;
  double presetDur = 30.0;
  double softCut = 3.0;
  bool shuffle = true;
  bool startFullscreen = false;

  for (int i = 1; i < argc; ++i) {
    std::string arg = argv[i];
    auto nextVal = [&]() -> std::string {
      return (i + 1 < argc) ? std::string(argv[++i]) : std::string();
    };
    if (arg == "--presetPath") st.presetDir = nextVal();
    else if (arg == "--texturePath") st.textureDir = nextVal();
    else if (arg == "--width") winW = std::max(320, std::atoi(nextVal().c_str()));
    else if (arg == "--height") winH = std::max(240, std::atoi(nextVal().c_str()));
    else if (arg == "--fps") st.targetFps = std::max(15, std::min(240, std::atoi(nextVal().c_str())));
    else if (arg == "--duration") presetDur = std::max(3.0, std::atof(nextVal().c_str()));
    else if (arg == "--softCut") softCut = std::max(0.0, std::atof(nextVal().c_str()));
    else if (arg == "--shuffle") shuffle = (nextVal() != "0");
    else if (arg == "--fullscreen") startFullscreen = (nextVal() == "1" || nextVal() == "true");
    else if (arg == "--title") st.trackTitle = nextVal();
  }

  SDL_SetHint(SDL_HINT_APP_NAME, "projectM");
  SDL_SetHint(SDL_HINT_AUDIO_DEVICE_STREAM_NAME, "projectM");

  if (SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO) != 0) {
    std::fprintf(stderr, "SDL_Init failed: %s\n", SDL_GetError());
    return 1;
  }

  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 3);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 3);
  SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_CORE);
  SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);

  Uint32 flags = SDL_WINDOW_OPENGL | SDL_WINDOW_RESIZABLE | SDL_WINDOW_ALLOW_HIGHDPI;
  if (startFullscreen) flags |= SDL_WINDOW_FULLSCREEN_DESKTOP;
  st.fullscreen = startFullscreen;

  st.window = SDL_CreateWindow(
    "OmniDeck projectM",
    SDL_WINDOWPOS_CENTERED,
    SDL_WINDOWPOS_CENTERED,
    winW,
    winH,
    flags
  );
  if (!st.window) {
    std::fprintf(stderr, "SDL_CreateWindow failed: %s\n", SDL_GetError());
    SDL_Quit();
    return 1;
  }

  st.glCtx = SDL_GL_CreateContext(st.window);
  if (!st.glCtx) {
    std::fprintf(stderr, "SDL_GL_CreateContext failed: %s\n", SDL_GetError());
    SDL_DestroyWindow(st.window);
    SDL_Quit();
    return 1;
  }
  SDL_GL_MakeCurrent(st.window, st.glCtx);
  SDL_GL_SetSwapInterval(1);

  st.pm = projectm_create();
  if (!st.pm) {
    std::fprintf(stderr, "projectm_create failed (OpenGL 3.3+ required)\n");
    SDL_GL_DeleteContext(st.glCtx);
    SDL_DestroyWindow(st.window);
    SDL_Quit();
    return 1;
  }

  int dw = winW, dh = winH;
  SDL_GL_GetDrawableSize(st.window, &dw, &dh);
  projectm_set_window_size(st.pm, dw, dh);
  projectm_set_fps(st.pm, st.targetFps);
  projectm_set_preset_duration(st.pm, presetDur);
  projectm_set_soft_cut_duration(st.pm, softCut);
  projectm_set_aspect_correction(st.pm, true);
  projectm_set_mesh_size(st.pm, 48, 36);

  if (!st.textureDir.empty()) {
    const char* paths[1] = { st.textureDir.c_str() };
    projectm_set_texture_search_paths(st.pm, paths, 1);
  }

  st.pl = projectm_playlist_create(st.pm);
  projectm_playlist_set_shuffle(st.pl, shuffle);
  projectm_playlist_set_preset_switched_event_callback(st.pl, onPresetSwitched, &st);

  if (!st.presetDir.empty()) {
    projectm_playlist_add_path(st.pl, st.presetDir.c_str(), true, false);
  }
  if (projectm_playlist_size(st.pl) > 0) {
    projectm_playlist_play_next(st.pl, true);
  } else {
    emitState(st);
  }

  // Open default SDL2 audio capture stream (routed cleanly by OmniDeck PipeWire watchdog)
  SDL_AudioSpec want{}, have{};
  want.freq = 44100;
  want.format = AUDIO_F32SYS;
  want.channels = 2;
  want.samples = 512;
  want.callback = sdlAudioCaptureCb;
  want.userdata = &st;
  st.audioDev = SDL_OpenAudioDevice(nullptr, 1, &want, &have, 0);
  if (st.audioDev > 0) {
    SDL_PauseAudioDevice(st.audioDev, 0);
  }

  // Background stdin command reader thread
  std::thread stdinThread([&]() {
    std::string line;
    while (st.running && std::getline(std::cin, line)) {
      if (line.empty()) continue;
      std::lock_guard<std::mutex> lk(st.cmdMutex);
      st.cmdQueue.push(std::move(line));
    }
    st.running = false;
  });
  stdinThread.detach();

  std::printf("{\"event\":\"ready\",\"pid\":%d}\n", static_cast<int>(SDL_GetWindowID(st.window)));
  std::fflush(stdout);

  const Uint32 frameMs = static_cast<Uint32>(std::max(1, 1000 / st.targetFps));
  std::vector<float> localPcm;

  while (st.running) {
    Uint32 frameStart = SDL_GetTicks();

    // 1. Drain SDL events (resize, quit, local keyboard shortcuts when focused)
    SDL_Event ev;
    while (SDL_PollEvent(&ev)) {
      if (ev.type == SDL_QUIT) {
        st.running = false;
      } else if (ev.type == SDL_WINDOWEVENT) {
        if (ev.window.event == SDL_WINDOWEVENT_SIZE_CHANGED || ev.window.event == SDL_WINDOWEVENT_RESIZED) {
          int w = 0, h = 0;
          SDL_GL_GetDrawableSize(st.window, &w, &h);
          if (w > 0 && h > 0) projectm_set_window_size(st.pm, w, h);
        }
      } else if (ev.type == SDL_KEYDOWN) {
        switch (ev.key.keysym.sym) {
          case SDLK_RIGHT:
          case SDLK_n:
            projectm_playlist_play_next(st.pl, (ev.key.keysym.mod & KMOD_SHIFT) != 0);
            break;
          case SDLK_LEFT:
          case SDLK_p:
            projectm_playlist_play_previous(st.pl, (ev.key.keysym.mod & KMOD_SHIFT) != 0);
            break;
          case SDLK_h:
            projectm_playlist_play_next(st.pl, true);
            break;
          case SDLK_l:
            projectm_set_preset_locked(st.pm, !projectm_get_preset_locked(st.pm));
            updateWindowTitle(st);
            emitState(st);
            break;
          case SDLK_r:
            projectm_playlist_set_shuffle(st.pl, !projectm_playlist_get_shuffle(st.pl));
            emitState(st);
            break;
          case SDLK_f:
          case SDLK_F11:
            setFullscreen(st, !st.fullscreen);
            break;
          case SDLK_ESCAPE:
            if (st.fullscreen) setFullscreen(st, false);
            break;
          default:
            break;
        }
      }
    }

    // 2. Drain remote JSON commands from OmniDeck
    {
      std::queue<std::string> pending;
      {
        std::lock_guard<std::mutex> lk(st.cmdMutex);
        std::swap(pending, st.cmdQueue);
      }
      while (!pending.empty()) {
        handleCommand(st, pending.front());
        pending.pop();
      }
    }

    // 3. Push captured stereo PCM into libprojectM
    {
      localPcm.clear();
      {
        std::lock_guard<std::mutex> lk(st.pcmMutex);
        localPcm.swap(st.pcmQueue);
      }
      if (!localPcm.empty()) {
        unsigned int maxFrames = projectm_pcm_get_max_samples();
        unsigned int frames = static_cast<unsigned int>(localPcm.size() / 2);
        if (frames > maxFrames) {
          size_t offset = (frames - maxFrames) * 2;
          projectm_pcm_add_float(st.pm, localPcm.data() + offset, maxFrames, PROJECTM_STEREO);
        } else if (frames > 0) {
          projectm_pcm_add_float(st.pm, localPcm.data(), frames, PROJECTM_STEREO);
        }
      }
    }

    // 4. Render & swap
    glClearColor(0.0f, 0.0f, 0.0f, 1.0f);
    glClear(GL_COLOR_BUFFER_BIT);
    projectm_opengl_render_frame(st.pm);
    SDL_GL_SwapWindow(st.window);

    Uint32 elapsed = SDL_GetTicks() - frameStart;
    if (elapsed < frameMs) {
      SDL_Delay(frameMs - elapsed);
    }
  }

  if (st.audioDev > 0) SDL_CloseAudioDevice(st.audioDev);
  if (st.pl) projectm_playlist_destroy(st.pl);
  if (st.pm) projectm_destroy(st.pm);
  if (st.glCtx) SDL_GL_DeleteContext(st.glCtx);
  if (st.window) SDL_DestroyWindow(st.window);
  SDL_Quit();
  return 0;
}
