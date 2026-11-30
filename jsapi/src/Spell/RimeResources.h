#ifndef LOLI_RIME_RESOURCES_H
#define LOLI_RIME_RESOURCES_H

#include <atomic>
#include <experimental/filesystem>
#include <functional>
#include <string>
#include <vector>

namespace loli::rime {

struct ResourcePaths {
    std::experimental::filesystem::path shared;
    std::experimental::filesystem::path prebuilt;
};

struct ResourceStatus {
    std::string state = "checking";
    std::string source = "none";
    std::string repairReason;
    std::string errorCategory;
    int progress = 0;
};

struct ResourceFileDescriptor {
    std::string path;
    uint64_t size = 0;
    std::string sha256;
};

struct ResourcePackageDescriptor {
    std::string source;
    std::string packageId;
    std::string dataVersion;
    std::experimental::filesystem::path archivePath;
    uint64_t archiveSize = 0;
    std::string archiveSha256;
    uint64_t unpackedSize = 0;
    std::vector<ResourceFileDescriptor> files;
};

using StatusCallback = std::function<void(const ResourceStatus&)>;

class ResourcePackageProvider {
public:
    virtual ~ResourcePackageProvider() = default;
    virtual const char* SourceName() const = 0;
    virtual bool Discover(const std::experimental::filesystem::path& slotRoot,
                          const std::string& expectedDataVersion,
                          ResourcePackageDescriptor* descriptor,
                          std::string* errorCategory) const = 0;
};

// Reserved interface for a future verified archive downloaded into
// /userdisk/loliapp/rime/packages. It is intentionally not registered in
// v1.12.94 and contains no URL or network implementation.
class DownloadedArchiveProvider : public ResourcePackageProvider {
public:
    const char* SourceName() const override { return "downloaded"; }
    bool Discover(const std::experimental::filesystem::path&, const std::string&,
                  ResourcePackageDescriptor*, std::string* errorCategory) const override {
        if (errorCategory) *errorCategory = "download_provider_unavailable";
        return false;
    }
};

// deepVerify=false（常规启动）：只校验 seal+文件存在+size，跳过逐文件 SHA-256
// （词库几十上百 MB，弱 ARM 上全量哈希要烧数秒 CPU，每次启动都做拖慢整个 app）。
// fullyVerified 出参告知本次激活的树是否经过完整哈希：false 时调用方应在
// rime 初始化失败后用 deepVerify=true 重试一次（保留静默损坏自愈能力）。
// 修复/新装路径始终全量哈希，安装时完整性门禁不变。
bool PrepareBundledResources(const std::experimental::filesystem::path& slotRoot,
                             const std::string& expectedDataVersion,
                             std::atomic<bool>& cancelled,
                             const StatusCallback& callback,
                             ResourcePaths* paths,
                             std::string* errorCategory,
                             bool deepVerify = true,
                             bool* fullyVerified = nullptr);

}  // namespace loli::rime

#endif
