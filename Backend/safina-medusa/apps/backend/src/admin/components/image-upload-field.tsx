import { Button, Input, Label } from "@medusajs/ui"
import { ArrowUpTray } from "@medusajs/icons"
import { useRef, useState } from "react"

interface ImageUploadFieldProps {
  label?: string
  value: string
  onChange: (url: string) => void
  placeholder?: string
}

export function ImageUploadField({
  label = "Image URL",
  value,
  onChange,
  placeholder = "https://... or upload",
}: ImageUploadFieldProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const formData = new FormData()
      formData.append("files", file)
      const res = await fetch("/admin/uploads", {
        method: "POST",
        body: formData,
      })
      const data = await res.json()
      const uploadedUrl = data?.files?.[0]?.url
      if (uploadedUrl) {
        onChange(uploadedUrl)
      }
    } catch (err) {
      console.error("Upload failed:", err)
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  return (
    <div className="space-y-2">
      {label && <Label className="text-xs font-medium">{label}</Label>}
      <div className="flex items-center gap-2">
        <Input
          value={value || ""}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1"
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          onChange={handleUpload}
          className="hidden"
        />
        <Button
          type="button"
          variant="secondary"
          size="small"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
        >
          <ArrowUpTray />
          {uploading ? "Uploading..." : "Upload"}
        </Button>
      </div>
      {value && (
        <div className="mt-1">
          <img
            src={value}
            alt="Preview"
            className="h-16 w-24 object-cover rounded border border-ui-border-base bg-ui-bg-subtle"
          />
        </div>
      )}
    </div>
  )
}

