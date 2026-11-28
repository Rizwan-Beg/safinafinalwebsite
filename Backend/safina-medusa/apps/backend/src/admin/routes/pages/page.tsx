import { defineRouteConfig } from "@medusajs/admin-sdk"
import { BookOpen, CheckCircleSolid } from "@medusajs/icons"
import { Container, Heading, Text, Input, Button, Label, Textarea, Badge } from "@medusajs/ui"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useState, useEffect } from "react"
import { ImageUploadField } from "../../components/image-upload-field"

export const config = defineRouteConfig({
  label: "Pages & Policies",
  icon: BookOpen,
})

const PAGE_KEYS = [
  { key: "about", label: "About Us" },
  { key: "contact", label: "Contact Page" },
  { key: "services", label: "Services" },
  { key: "manufacturing", label: "Manufacturing" },
  { key: "privacy-policy", label: "Privacy Policy" },
  { key: "shipping-policy", label: "Shipping Policy" },
  { key: "return-refund-policy", label: "Return & Refund Policy" },
  { key: "terms-conditions", label: "Terms & Conditions" },
]

export default function PagesPoliciesAdminPage() {
  const queryClient = useQueryClient()
  const [activeKey, setActiveKey] = useState("about")
  const [draft, setDraft] = useState<Record<string, any>>({})
  const [saved, setSaved] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ["admin-cms-pages"],
    queryFn: async () => {
      const res = await fetch("/admin/cms?namespace=page")
      return res.json()
    },
  })

  useEffect(() => {
    if (data?.data) setDraft(data.data)
  }, [data])

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/admin/cms", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          namespace: "page",
          key: activeKey,
          title: PAGE_KEYS.find((p) => p.key === activeKey)?.label || activeKey,
          data: draft[activeKey] || {},
        }),
      })
      return res.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-cms-pages"] })
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    },
  })

  const current = draft[activeKey] || {}
  const update = (patch: Record<string, any>) => {
    setDraft((prev) => ({
      ...prev,
      [activeKey]: { ...(prev[activeKey] || {}), ...patch },
    }))
  }

  if (isLoading) {
    return (
      <Container className="p-8">
        <Text>Loading Pages & Policies...</Text>
      </Container>
    )
  }

  const isPolicy = activeKey.includes("policy") || activeKey === "terms-conditions"

  return (
    <div className="flex flex-col gap-6 pb-12">
      <Container className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <Heading level="h1">Pages & Legal Policies</Heading>
          <Text className="text-ui-fg-subtle mt-1">
            Edit copy, headings, images, and policy documents across your storefront pages.
          </Text>
        </div>
        <div className="flex items-center gap-3">
          {saved && (
            <Badge color="green" className="flex items-center gap-1">
              <CheckCircleSolid /> Saved
            </Badge>
          )}
          <Button onClick={() => saveMutation.mutate()} isLoading={saveMutation.isPending}>
            Save {PAGE_KEYS.find((p) => p.key === activeKey)?.label}
          </Button>
        </div>
      </Container>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Container className="lg:col-span-3 p-3 h-fit">
          <div className="flex flex-col gap-1">
            {PAGE_KEYS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setActiveKey(p.key)}
                className={`text-left px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                  activeKey === p.key
                    ? "bg-ui-bg-interactive text-ui-fg-on-color"
                    : "text-ui-fg-subtle hover:bg-ui-bg-subtle-hover hover:text-ui-fg-base"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </Container>

        <Container className="lg:col-span-9 p-6 space-y-5">
          {activeKey === "about" && (
            <>
              <Heading level="h2">About Us Page</Heading>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Hero Eyebrow</Label>
                  <Input value={current.eyebrow || ""} onChange={(e) => update({ eyebrow: e.target.value })} />
                </div>
                <div>
                  <Label>Hero Title</Label>
                  <Input value={current.heroTitle || ""} onChange={(e) => update({ heroTitle: e.target.value })} />
                </div>
              </div>
              <ImageUploadField
                label="Hero Image"
                value={current.heroImage || ""}
                onChange={(url) => update({ heroImage: url })}
              />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Legacy Eyebrow</Label>
                  <Input value={current.legacyEyebrow || ""} onChange={(e) => update({ legacyEyebrow: e.target.value })} />
                </div>
                <div>
                  <Label>Legacy Heading</Label>
                  <Input value={current.legacyHeading || ""} onChange={(e) => update({ legacyHeading: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Legacy Quote</Label>
                <Input value={current.legacyQuote || ""} onChange={(e) => update({ legacyQuote: e.target.value })} />
              </div>
              <ImageUploadField
                label="Legacy Portrait Image"
                value={current.legacyImage || ""}
                onChange={(url) => update({ legacyImage: url })}
              />
            </>
          )}

          {activeKey === "contact" && (
            <>
              <Heading level="h2">Contact Page</Heading>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Eyebrow</Label>
                  <Input value={current.eyebrow || ""} onChange={(e) => update({ eyebrow: e.target.value })} />
                </div>
                <div>
                  <Label>Heading</Label>
                  <Input value={current.heading || ""} onChange={(e) => update({ heading: e.target.value })} />
                </div>
                <div>
                  <Label>Showroom Address</Label>
                  <Input value={current.showroomAddress || ""} onChange={(e) => update({ showroomAddress: e.target.value })} />
                </div>
                <div>
                  <Label>Phone</Label>
                  <Input value={current.phone || ""} onChange={(e) => update({ phone: e.target.value })} />
                </div>
                <div>
                  <Label>Email</Label>
                  <Input value={current.email || ""} onChange={(e) => update({ email: e.target.value })} />
                </div>
                <div>
                  <Label>Atelier Hours</Label>
                  <Input value={current.hours || ""} onChange={(e) => update({ hours: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Description</Label>
                <Textarea value={current.description || ""} onChange={(e) => update({ description: e.target.value })} />
              </div>
              <div>
                <Label>Enquiry Topics (comma-separated)</Label>
                <Input
                  value={(current.topics || []).join(", ")}
                  onChange={(e) =>
                    update({
                      topics: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                    })
                  }
                />
              </div>
            </>
          )}

          {(activeKey === "services" || activeKey === "manufacturing") && (
            <>
              <Heading level="h2">{activeKey === "services" ? "Services Page" : "Manufacturing Page"}</Heading>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Eyebrow</Label>
                  <Input value={current.eyebrow || ""} onChange={(e) => update({ eyebrow: e.target.value })} />
                </div>
                <div>
                  <Label>Heading</Label>
                  <Input value={current.heading || ""} onChange={(e) => update({ heading: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Description</Label>
                <Textarea value={current.description || ""} onChange={(e) => update({ description: e.target.value })} />
              </div>
            </>
          )}

          {isPolicy && (
            <>
              <Heading level="h2">{current.title || activeKey}</Heading>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Page Title</Label>
                  <Input value={current.title || ""} onChange={(e) => update({ title: e.target.value })} />
                </div>
                <div>
                  <Label>Last Updated Label</Label>
                  <Input value={current.lastUpdated || ""} onChange={(e) => update({ lastUpdated: e.target.value })} />
                </div>
              </div>
              <div>
                <Label>Custom Policy Content (Markdown / Text — leave empty to use built-in default)</Label>
                <Textarea
                  rows={14}
                  value={current.body || ""}
                  placeholder="Enter custom policy sections here. Leave blank to keep the built-in default legal text."
                  onChange={(e) => update({ body: e.target.value })}
                />
              </div>
            </>
          )}
        </Container>
      </div>
    </div>
  )
}

