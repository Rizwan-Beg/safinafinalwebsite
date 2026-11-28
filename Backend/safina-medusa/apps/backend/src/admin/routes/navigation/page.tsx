import { defineRouteConfig } from "@medusajs/admin-sdk"
import { GlobeEurope, Plus, Trash, CheckCircleSolid } from "@medusajs/icons"
import { Container, Heading, Text, Input, Button, Label, Textarea, Badge } from "@medusajs/ui"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useState, useEffect } from "react"

export const config = defineRouteConfig({
  label: "Navigation & Site",
  icon: GlobeEurope,
})

export default function NavigationSiteAdminPage() {
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState<"header" | "footer" | "seo">("header")
  const [draft, setDraft] = useState<Record<string, any>>({})
  const [saved, setSaved] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ["admin-cms-navigation"],
    queryFn: async () => {
      const res = await fetch("/admin/cms?namespace=navigation")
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
          namespace: "navigation",
          key: activeTab,
          title: activeTab,
          data: draft[activeTab] || {},
        }),
      })
      return res.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-cms-navigation"] })
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    },
  })

  const current = draft[activeTab] || {}
  const update = (patch: Record<string, any>) => {
    setDraft((prev) => ({
      ...prev,
      [activeTab]: { ...(prev[activeTab] || {}), ...patch },
    }))
  }

  if (isLoading) {
    return (
      <Container className="p-8">
        <Text>Loading Navigation & Site Settings...</Text>
      </Container>
    )
  }

  return (
    <div className="flex flex-col gap-6 pb-12">
      <Container className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <Heading level="h1">Navigation, Footer & Site Settings</Heading>
          <Text className="text-ui-fg-subtle mt-1">
            Manage header links, footer columns, contact details, social URLs, and SEO metadata.
          </Text>
        </div>
        <div className="flex items-center gap-3">
          {saved && (
            <Badge color="green" className="flex items-center gap-1">
              <CheckCircleSolid /> Saved
            </Badge>
          )}
          <Button onClick={() => saveMutation.mutate()} isLoading={saveMutation.isPending}>
            Save Changes
          </Button>
        </div>
      </Container>

      <div className="flex gap-2">
        {(["header", "footer", "seo"] as const).map((tab) => (
          <Button
            key={tab}
            variant={activeTab === tab ? "primary" : "secondary"}
            onClick={() => setActiveTab(tab)}
          >
            {tab === "header" ? "Header Navigation" : tab === "footer" ? "Footer & Contact" : "SEO & Metadata"}
          </Button>
        ))}
      </div>

      <Container className="p-6 space-y-6">
        {activeTab === "header" && (
          <div className="space-y-6">
            <div>
              <Label>Consultation CTA Label</Label>
              <Input
                value={current.consultationLabel || ""}
                onChange={(e) => update({ consultationLabel: e.target.value })}
              />
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Heading level="h2">Homepage Header Links</Heading>
                <Button
                  size="small"
                  variant="secondary"
                  onClick={() =>
                    update({
                      homeLinks: [...(current.homeLinks || []), { label: "NEW LINK", href: "/", type: "link" }],
                    })
                  }
                >
                  <Plus /> Add Link
                </Button>
              </div>
              {(current.homeLinks || []).map((link: any, idx: number) => (
                <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                  <div className="md:col-span-5">
                    <Input
                      value={link.label || ""}
                      placeholder="Label"
                      onChange={(e) => {
                        const homeLinks = [...current.homeLinks]
                        homeLinks[idx] = { ...link, label: e.target.value }
                        update({ homeLinks })
                      }}
                    />
                  </div>
                  <div className="md:col-span-5">
                    <Input
                      value={link.href || ""}
                      placeholder="/path"
                      onChange={(e) => {
                        const homeLinks = [...current.homeLinks]
                        homeLinks[idx] = { ...link, href: e.target.value }
                        update({ homeLinks })
                      }}
                    />
                  </div>
                  <div className="md:col-span-2 flex justify-end">
                    <Button
                      size="small"
                      variant="danger"
                      onClick={() =>
                        update({
                          homeLinks: current.homeLinks.filter((_: any, i: number) => i !== idx),
                        })
                      }
                    >
                      <Trash />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "footer" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>Brand Name</Label>
                <Input
                  value={current.brandName || ""}
                  onChange={(e) => update({ brandName: e.target.value })}
                />
              </div>
              <div>
                <Label>Copyright Text</Label>
                <Input
                  value={current.copyrightText || ""}
                  onChange={(e) => update({ copyrightText: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label>Brand Description</Label>
              <Textarea
                value={current.description || ""}
                onChange={(e) => update({ description: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label>Showroom Address</Label>
                <Input
                  value={current.address || ""}
                  onChange={(e) => update({ address: e.target.value })}
                />
              </div>
              <div>
                <Label>Phone</Label>
                <Input
                  value={current.phone || ""}
                  onChange={(e) => update({ phone: e.target.value })}
                />
              </div>
              <div>
                <Label>Email</Label>
                <Input
                  value={current.email || ""}
                  onChange={(e) => update({ email: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <Label>Instagram URL</Label>
                <Input
                  value={current.socialLinks?.instagram || ""}
                  onChange={(e) =>
                    update({ socialLinks: { ...(current.socialLinks || {}), instagram: e.target.value } })
                  }
                />
              </div>
              <div>
                <Label>Facebook URL</Label>
                <Input
                  value={current.socialLinks?.facebook || ""}
                  onChange={(e) =>
                    update({ socialLinks: { ...(current.socialLinks || {}), facebook: e.target.value } })
                  }
                />
              </div>
              <div>
                <Label>X / Twitter URL</Label>
                <Input
                  value={current.socialLinks?.twitter || ""}
                  onChange={(e) =>
                    update({ socialLinks: { ...(current.socialLinks || {}), twitter: e.target.value } })
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Heading level="h3">Collection Column Links</Heading>
                  <Button
                    size="small"
                    variant="secondary"
                    onClick={() =>
                      update({
                        collectionLinks: [...(current.collectionLinks || []), { label: "New Link", href: "/" }],
                      })
                    }
                  >
                    <Plus />
                  </Button>
                </div>
                {(current.collectionLinks || []).map((link: any, idx: number) => (
                  <div key={idx} className="flex gap-2">
                    <Input
                      value={link.label}
                      onChange={(e) => {
                        const collectionLinks = [...current.collectionLinks]
                        collectionLinks[idx] = { ...link, label: e.target.value }
                        update({ collectionLinks })
                      }}
                    />
                    <Input
                      value={link.href}
                      onChange={(e) => {
                        const collectionLinks = [...current.collectionLinks]
                        collectionLinks[idx] = { ...link, href: e.target.value }
                        update({ collectionLinks })
                      }}
                    />
                    <Button
                      size="small"
                      variant="danger"
                      onClick={() =>
                        update({
                          collectionLinks: current.collectionLinks.filter((_: any, i: number) => i !== idx),
                        })
                      }
                    >
                      <Trash />
                    </Button>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Heading level="h3">Concierge Column Links</Heading>
                  <Button
                    size="small"
                    variant="secondary"
                    onClick={() =>
                      update({
                        conciergeLinks: [...(current.conciergeLinks || []), { label: "New Link", href: "/" }],
                      })
                    }
                  >
                    <Plus />
                  </Button>
                </div>
                {(current.conciergeLinks || []).map((link: any, idx: number) => (
                  <div key={idx} className="flex gap-2">
                    <Input
                      value={link.label}
                      onChange={(e) => {
                        const conciergeLinks = [...current.conciergeLinks]
                        conciergeLinks[idx] = { ...link, label: e.target.value }
                        update({ conciergeLinks })
                      }}
                    />
                    <Input
                      value={link.href}
                      onChange={(e) => {
                        const conciergeLinks = [...current.conciergeLinks]
                        conciergeLinks[idx] = { ...link, href: e.target.value }
                        update({ conciergeLinks })
                      }}
                    />
                    <Button
                      size="small"
                      variant="danger"
                      onClick={() =>
                        update({
                          conciergeLinks: current.conciergeLinks.filter((_: any, i: number) => i !== idx),
                        })
                      }
                    >
                      <Trash />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "seo" && (
          <div className="space-y-4">
            <div>
              <Label>Default Site Title</Label>
              <Input
                value={current.siteTitle || ""}
                onChange={(e) => update({ siteTitle: e.target.value })}
              />
            </div>
            <div>
              <Label>Meta Description</Label>
              <Textarea
                value={current.metaDescription || ""}
                onChange={(e) => update({ metaDescription: e.target.value })}
              />
            </div>
            <div>
              <Label>Keywords (comma-separated)</Label>
              <Input
                value={current.keywords || ""}
                onChange={(e) => update({ keywords: e.target.value })}
              />
            </div>
          </div>
        )}
      </Container>
    </div>
  )
}

