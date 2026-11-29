#include "Spell/RimeResources.h"

#include <miniz/miniz.h>
#include <yaml-cpp/yaml.h>

#include <array>
#include <algorithm>
#include <cctype>
#include <cerrno>
#include <chrono>
#include <cstring>
#include <fcntl.h>
#include <fstream>
#include <map>
#include <set>
#include <stdexcept>
#include <sys/stat.h>
#include <sys/statvfs.h>
#include <unistd.h>
#include <vector>

namespace fs = std::experimental::filesystem;

namespace loli::rime {
namespace {

constexpr uint64_t kMaximumArchiveBytes = 128ULL * 1024 * 1024;
constexpr uint64_t kMaximumUnpackedBytes = 256ULL * 1024 * 1024;
constexpr uint64_t kMinimumFreeMargin = 8ULL * 1024 * 1024;
constexpr size_t kMaximumFiles = 128;
// 独立下载词库落点（app.js 启动后拉取，避免 30MB+ 词库打进安装包）
constexpr const char* kDownloadedArchiveDir = "/userdisk/loliapp/rime/packages";

using loli::rime::ResourceFileDescriptor;
using loli::rime::ResourcePackageDescriptor;

class Sha256 {
public:
    Sha256() { Reset(); }
    void Update(const unsigned char* data, size_t length) {
        total_ += length;
        while (length) {
            size_t take = std::min(length, block_.size() - used_);
            std::memcpy(block_.data() + used_, data, take);
            used_ += take;
            data += take;
            length -= take;
            if (used_ == block_.size()) {
                Transform(block_.data());
                used_ = 0;
            }
        }
    }
    std::string Finish() {
        uint64_t bitLength = static_cast<uint64_t>(total_) * 8;
        block_[used_++] = 0x80;
        if (used_ > 56) {
            std::fill(block_.begin() + used_, block_.end(), 0);
            Transform(block_.data());
            used_ = 0;
        }
        std::fill(block_.begin() + used_, block_.begin() + 56, 0);
        for (int i = 0; i < 8; ++i)
            block_[63 - i] = static_cast<unsigned char>(bitLength >> (i * 8));
        Transform(block_.data());
        static const char* digits = "0123456789abcdef";
        std::string output;
        output.reserve(64);
        for (uint32_t word : state_)
            for (int shift = 28; shift >= 0; shift -= 4)
                output.push_back(digits[(word >> shift) & 15]);
        return output;
    }
private:
    static uint32_t Rotate(uint32_t value, int amount) {
        return (value >> amount) | (value << (32 - amount));
    }
    void Reset() {
        state_ = {0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,
                  0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19};
        used_ = total_ = 0;
    }
    void Transform(const unsigned char* input) {
        static const uint32_t constants[64] = {
            0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
            0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
            0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
            0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
            0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
            0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
            0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
            0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2};
        uint32_t words[64] = {};
        for (int i = 0; i < 16; ++i)
            words[i] = (uint32_t(input[i*4]) << 24) | (uint32_t(input[i*4+1]) << 16) |
                       (uint32_t(input[i*4+2]) << 8) | uint32_t(input[i*4+3]);
        for (int i = 16; i < 64; ++i) {
            uint32_t s0 = Rotate(words[i-15],7) ^ Rotate(words[i-15],18) ^ (words[i-15] >> 3);
            uint32_t s1 = Rotate(words[i-2],17) ^ Rotate(words[i-2],19) ^ (words[i-2] >> 10);
            words[i] = words[i-16] + s0 + words[i-7] + s1;
        }
        uint32_t a=state_[0],b=state_[1],c=state_[2],d=state_[3],e=state_[4],f=state_[5],g=state_[6],h=state_[7];
        for (int i = 0; i < 64; ++i) {
            uint32_t s1=Rotate(e,6)^Rotate(e,11)^Rotate(e,25), ch=(e&f)^((~e)&g);
            uint32_t t1=h+s1+ch+constants[i]+words[i];
            uint32_t s0=Rotate(a,2)^Rotate(a,13)^Rotate(a,22), maj=(a&b)^(a&c)^(b&c);
            uint32_t t2=s0+maj;
            h=g; g=f; f=e; e=d+t1; d=c; c=b; b=a; a=t1+t2;
        }
        state_[0]+=a; state_[1]+=b; state_[2]+=c; state_[3]+=d;
        state_[4]+=e; state_[5]+=f; state_[6]+=g; state_[7]+=h;
    }
    std::array<uint32_t,8> state_{};
    std::array<unsigned char,64> block_{};
    size_t used_ = 0;
    size_t total_ = 0;
};

std::string FileSha256(const fs::path& path) {
    std::ifstream input(path, std::ios::binary);
    if (!input) return {};
    Sha256 hash;
    std::array<unsigned char, 64 * 1024> buffer{};
    while (input) {
        input.read(reinterpret_cast<char*>(buffer.data()), buffer.size());
        std::streamsize count = input.gcount();
        if (count > 0) hash.Update(buffer.data(), static_cast<size_t>(count));
    }
    return hash.Finish();
}

bool IsSafeId(const std::string& value) {
    if (value.empty() || value.find("..") != std::string::npos) return false;
    for (unsigned char c : value)
        if (!(std::isalnum(c) || c == '.' || c == '_' || c == '-')) return false;
    return true;
}

bool IsSafeRelativePath(const std::string& value) {
    if (value.empty() || value.size() > 240 || value.front() == '/' ||
        value.find('\\') != std::string::npos || value.find('\0') != std::string::npos) return false;
    fs::path path(value);
    if (path.is_absolute()) return false;
    for (const auto& part : path)
        if (part == ".." || part == "." || part.empty()) return false;
    // GCC 7 experimental::filesystem has no lexically_normal; manual normalize
    fs::path normalized;
    for (const auto& part : path) {
        if (part == ".") continue;
        if (part == "..") {
            std::string s = normalized.string();
            auto pos = s.rfind('/');
            if (pos == std::string::npos) normalized.clear();
            else normalized = s.substr(0, pos);
            continue;
        }
        if (!normalized.empty()) normalized /= part;
        else normalized = part;
    }
    return normalized.generic_string() == value;
}

bool IsSha256(const std::string& value) {
    if (value.size() != 64) return false;
    for (unsigned char c : value) if (!std::isxdigit(c)) return false;
    return true;
}

void Report(const StatusCallback& callback, const std::string& state,
            const std::string& source, int progress, const std::string& reason = {},
            const std::string& error = {}) {
    if (!callback) return;
    ResourceStatus status;
    status.state = state;
    status.source = source;
    status.progress = std::max(0, std::min(100, progress));
    status.repairReason = reason;
    status.errorCategory = error;
    callback(status);
}

bool LoadBundledDescriptor(const fs::path& slotRoot, const std::string& expectedVersion,
                           ResourcePackageDescriptor* descriptor, std::string* error) {
    try {
        YAML::Node root = YAML::LoadFile((slotRoot / "rime/package.json").string());
        if (root["formatVersion"].as<int>(0) != 1) throw std::runtime_error("format");
        descriptor->packageId = root["packageId"].as<std::string>("");
        descriptor->dataVersion = root["dataVersion"].as<std::string>("");
        if (!IsSafeId(descriptor->packageId) || descriptor->dataVersion != expectedVersion)
            throw std::runtime_error("identity");
        YAML::Node archive = root["archive"];
        std::string relativeArchive = archive["path"].as<std::string>("");
        if (!IsSafeRelativePath(relativeArchive) || relativeArchive.rfind("packages/", 0) != 0 ||
            archive["format"].as<std::string>("") != "zip") throw std::runtime_error("archive");
        descriptor->archivePath = slotRoot / "rime" / relativeArchive;
        // 独立下载词库：安装包只带小清单，大 zip 由 app.js 启动后下载到 /userdisk 持久分区；
        // 槽位缺 zip 时回退到下载目录，清单中的 size/sha256 校验保持不变。
        std::error_code fallbackError;
        if (!fs::is_regular_file(descriptor->archivePath, fallbackError)) {
            fs::path downloaded = fs::path(kDownloadedArchiveDir) / fs::path(relativeArchive).filename();
            if (fs::is_regular_file(downloaded, fallbackError)) descriptor->archivePath = downloaded;
        }
        descriptor->archiveSize = archive["size"].as<uint64_t>(0);
        descriptor->archiveSha256 = archive["sha256"].as<std::string>("");
        descriptor->unpackedSize = root["unpackedSize"].as<uint64_t>(0);
        if (!descriptor->archiveSize || descriptor->archiveSize > kMaximumArchiveBytes ||
            !IsSha256(descriptor->archiveSha256) || !descriptor->unpackedSize ||
            descriptor->unpackedSize > kMaximumUnpackedBytes) throw std::runtime_error("limits");
        YAML::Node files = root["files"];
        if (!files.IsSequence() || files.size() == 0 || files.size() > kMaximumFiles)
            throw std::runtime_error("files");
        std::set<std::string> seen;
        uint64_t sum = 0;
        for (const auto& item : files) {
            ResourceFileDescriptor file;
            file.path = item["path"].as<std::string>("");
            file.size = item["size"].as<uint64_t>(0);
            file.sha256 = item["sha256"].as<std::string>("");
            if (!IsSafeRelativePath(file.path) || !seen.insert(file.path).second ||
                file.size > kMaximumUnpackedBytes || !IsSha256(file.sha256) ||
                sum > kMaximumUnpackedBytes - file.size) throw std::runtime_error("file_entry");
            sum += file.size;
            descriptor->files.push_back(file);
        }
        if (sum != descriptor->unpackedSize) throw std::runtime_error("unpacked_size");
        return true;
    } catch (...) {
        if (error) *error = "package_manifest_invalid";
        return false;
    }
}

class BundledArchiveProvider final : public ResourcePackageProvider {
public:
    const char* SourceName() const override { return "bundled"; }

    bool Discover(const fs::path& slotRoot, const std::string& expectedDataVersion,
                  ResourcePackageDescriptor* descriptor,
                  std::string* errorCategory) const override {
        if (!descriptor) {
            if (errorCategory) *errorCategory = "descriptor_missing";
            return false;
        }
        descriptor->source = SourceName();
        return LoadBundledDescriptor(slotRoot, expectedDataVersion, descriptor, errorCategory);
    }
};

bool ValidateTree(const fs::path& root, const ResourcePackageDescriptor& descriptor,
                  std::atomic<bool>& cancelled, const StatusCallback& callback,
                  const std::string& reason, bool deep = true) {
    std::error_code ec;
    std::ifstream complete(root / ".complete");
    std::string seal;
    std::getline(complete, seal);
    if (seal != descriptor.archiveSha256) return false;
    // Reject missing, replaced, or resized payloads before reading the large
    // table. This keeps the common repair path responsive without weakening
    // the full SHA-256 verification required for a valid tree.
    for (const auto& file : descriptor.files) {
        if (cancelled.load()) return false;
        fs::path target = root / file.path;
        if (!fs::is_regular_file(target, ec) || fs::is_symlink(target, ec) ||
            fs::file_size(target, ec) != file.size) return false;
    }
    // 浅校验（常规启动）到此为止：seal 在安装时全量哈希通过后才写入，
    // 之后信任 size 一致即内容一致；静默损坏由 rime 初始化失败触发深度重试兜底
    if (!deep) {
        Report(callback, "validating", descriptor.source, 100, reason);
        return true;
    }
    std::vector<const ResourceFileDescriptor*> ordered;
    ordered.reserve(descriptor.files.size());
    for (const auto& file : descriptor.files) ordered.push_back(&file);
    std::sort(ordered.begin(), ordered.end(), [](const auto* left, const auto* right) {
        return left->size < right->size;
    });
    uint64_t done = 0;
    for (const auto* file : ordered) {
        if (cancelled.load()) return false;
        fs::path target = root / file->path;
        if (FileSha256(target) != file->sha256) return false;
        done += file->size;
        Report(callback, "validating", descriptor.source,
               static_cast<int>((done * 100) / descriptor.unpackedSize), reason);
    }
    return true;
}

bool HasFreeSpace(const fs::path& dataRoot, uint64_t required) {
    struct statvfs info {};
    if (::statvfs(dataRoot.c_str(), &info) != 0) return false;
    uint64_t available = static_cast<uint64_t>(info.f_bavail) * info.f_frsize;
    return available >= required + kMinimumFreeMargin;
}

bool FsyncFile(const fs::path& path) {
    int fd = ::open(path.c_str(), O_RDONLY | O_CLOEXEC);
    if (fd < 0) return false;
    bool ok = ::fsync(fd) == 0;
    ::close(fd);
    return ok;
}

bool FsyncDirectory(const fs::path& path) {
    int fd = ::open(path.c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    if (fd < 0) return false;
    bool ok = ::fsync(fd) == 0;
    ::close(fd);
    return ok;
}

bool ExtractArchive(const ResourcePackageDescriptor& descriptor, const fs::path& target,
                    std::atomic<bool>& cancelled, const StatusCallback& callback,
                    const std::string& reason, std::string* error) {
    mz_zip_archive archive{};
    mz_zip_zero_struct(&archive);
    if (!mz_zip_reader_init_file(&archive, descriptor.archivePath.c_str(), 0)) {
        if (error) *error = "archive_open_failed";
        return false;
    }
    std::map<std::string, const ResourceFileDescriptor*> allowed;
    for (const auto& file : descriptor.files) allowed[file.path] = &file;
    std::set<std::string> found;
    uint64_t done = 0;
    bool ok = true;
    mz_uint count = mz_zip_reader_get_num_files(&archive);
    if (count != descriptor.files.size() || count > kMaximumFiles) ok = false;
    for (mz_uint index = 0; ok && index < count; ++index) {
        if (cancelled.load()) { ok = false; if (error) *error = "cancelled"; break; }
        mz_zip_archive_file_stat stat{};
        if (!mz_zip_reader_file_stat(&archive, index, &stat)) { ok = false; break; }
        std::string relative(stat.m_filename);
        auto expected = allowed.find(relative);
        unsigned int mode = stat.m_external_attr >> 16;
        if (!IsSafeRelativePath(relative) || stat.m_is_directory || stat.m_is_encrypted ||
            !stat.m_is_supported || expected == allowed.end() || !found.insert(relative).second ||
            stat.m_uncomp_size != expected->second->size ||
            (mode && (mode & S_IFMT) != S_IFREG)) { ok = false; break; }
        fs::path output = target / relative;
        std::error_code ec;
        fs::create_directories(output.parent_path(), ec);
        if (ec || !mz_zip_reader_extract_to_file(&archive, index, output.c_str(), 0)) { ok = false; break; }
        ::chmod(output.c_str(), 0600);
        if (!FsyncFile(output)) { ok = false; break; }
        done += expected->second->size;
        Report(callback, "extracting", descriptor.source,
               static_cast<int>((done * 100) / descriptor.unpackedSize), reason);
    }
    mz_zip_reader_end(&archive);
    if (!ok || found.size() != descriptor.files.size()) {
        if (error && error->empty()) *error = "archive_extract_failed";
        return false;
    }
    return true;
}

void CleanupChildrenExcept(const fs::path& root, const std::string& keep) {
    std::error_code ec;
    if (!fs::is_directory(root, ec)) return;
    for (const auto& item : fs::directory_iterator(root, ec)) {
        if (item.path().filename() != keep) fs::remove_all(item.path(), ec);
    }
}

bool Activate(const fs::path& temporary, const fs::path& destination,
              const ResourcePackageDescriptor& descriptor, std::string* error) {
    fs::path seal = temporary / ".complete";
    {
        std::ofstream output(seal, std::ios::trunc);
        output << descriptor.archiveSha256 << "\n";
        output.flush();
        if (!output) { if (error) *error = "seal_write_failed"; return false; }
    }
    ::chmod(seal.c_str(), 0600);
    if (!FsyncFile(seal)) { if (error) *error = "seal_sync_failed"; return false; }
    if (!FsyncDirectory(temporary)) { if (error) *error = "directory_sync_failed"; return false; }
    std::error_code ec;
    fs::path backup = destination;
    backup += ".old." + std::to_string(::getpid());
    fs::remove_all(backup, ec);
    bool hadDestination = fs::exists(destination, ec);
    if (hadDestination) {
        fs::rename(destination, backup, ec);
        if (ec) { if (error) *error = "replace_prepare_failed"; return false; }
    }
    fs::rename(temporary, destination, ec);
    if (ec) {
        if (hadDestination) {
            std::error_code restoreError;
            fs::rename(backup, destination, restoreError);
        }
        if (error) *error = "replace_failed";
        return false;
    }
    if (!FsyncDirectory(destination.parent_path())) {
        if (error) *error = "activation_sync_failed";
        return false;
    }
    fs::remove_all(backup, ec);
    return true;
}

}  // namespace

bool PrepareBundledResources(const fs::path& slotRoot, const std::string& expectedDataVersion,
                             std::atomic<bool>& cancelled, const StatusCallback& callback,
                             ResourcePaths* paths, std::string* errorCategory,
                             bool deepVerify, bool* fullyVerified) {
    if (fullyVerified) *fullyVerified = false;
    ResourcePackageDescriptor descriptor;
    Report(callback, "checking", "bundled", 0);
    BundledArchiveProvider provider;
    if (!provider.Discover(slotRoot, expectedDataVersion, &descriptor, errorCategory)) return false;

    fs::path dataRoot = "/userdisk/loliapp/rime";
    fs::path resources = dataRoot / "resources";
    fs::path work = dataRoot / "work";
    fs::path destination = resources / descriptor.packageId;
    std::error_code ec;
    fs::create_directories(resources, ec);
    fs::create_directories(work, ec);
    fs::create_directories(dataRoot / "packages", ec);
    fs::create_directories(dataRoot / "user", ec);
    fs::create_directories(dataRoot / "staging", ec);
    if (ec) { if (errorCategory) *errorCategory = "data_directory"; return false; }
    ::chmod(dataRoot.c_str(), 0700);
    ::chmod(resources.c_str(), 0700);
    ::chmod(work.c_str(), 0700);
    CleanupChildrenExcept(work, "");

    std::string reason = fs::exists(destination, ec) ? "corrupt" :
        (fs::is_empty(resources, ec) ? "missing" : "version_changed");
    if (ValidateTree(destination, descriptor, cancelled, callback, reason, deepVerify)) {
        if (fullyVerified) *fullyVerified = deepVerify;
        paths->shared = destination / "shared";
        paths->prebuilt = destination / "build";
        CleanupChildrenExcept(resources, descriptor.packageId);
        Report(callback, "ready", descriptor.source, 100);
        return true;
    }
    if (cancelled.load()) { if (errorCategory) *errorCategory = "cancelled"; return false; }

    if (!fs::is_regular_file(descriptor.archivePath, ec) ||
        fs::file_size(descriptor.archivePath, ec) != descriptor.archiveSize ||
        FileSha256(descriptor.archivePath) != descriptor.archiveSha256) {
        if (errorCategory) *errorCategory = "archive_invalid";
        Report(callback, "error", descriptor.source, 0, reason,
               errorCategory ? *errorCategory : "archive_invalid");
        return false;
    }
    if (!HasFreeSpace(dataRoot, descriptor.unpackedSize)) {
        if (errorCategory) *errorCategory = "insufficient_space";
        Report(callback, "error", descriptor.source, 0, reason,
               errorCategory ? *errorCategory : "insufficient_space");
        return false;
    }

    fs::path temporary = work / (descriptor.packageId + "." + std::to_string(::getpid()) + ".tmp");
    fs::remove_all(temporary, ec);
    fs::create_directories(temporary, ec);
    if (ec) { if (errorCategory) *errorCategory = "temporary_directory"; return false; }
    Report(callback, "extracting", descriptor.source, 0, reason);
    if (!ExtractArchive(descriptor, temporary, cancelled, callback, reason, errorCategory)) {
        fs::remove_all(temporary, ec);
        return false;
    }
    // Validate payload before writing the activation seal.
    {
        std::ofstream provisional(temporary / ".complete", std::ios::trunc);
        provisional << descriptor.archiveSha256 << "\n";
    }
    Report(callback, "validating", descriptor.source, 0, reason);
    if (!ValidateTree(temporary, descriptor, cancelled, callback, reason, /*deep=*/true)) {
        fs::remove_all(temporary, ec);
        if (errorCategory) *errorCategory = cancelled.load() ? "cancelled" : "payload_invalid";
        return false;
    }
    fs::remove(temporary / ".complete", ec);
    Report(callback, "activating", descriptor.source, 100, reason);
    if (!Activate(temporary, destination, descriptor, errorCategory)) {
        fs::remove_all(temporary, ec);
        return false;
    }
    CleanupChildrenExcept(resources, descriptor.packageId);
    paths->shared = destination / "shared";
    paths->prebuilt = destination / "build";
    if (fullyVerified) *fullyVerified = true;
    Report(callback, "ready", descriptor.source, 100, reason);
    return true;
}

}  // namespace loli::rime
