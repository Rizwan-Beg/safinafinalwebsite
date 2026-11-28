import { defineRouteConfig } from "@medusajs/admin-sdk"
import { SquaresPlus, ArrowUpMini, ArrowDownMini, Plus, Trash, CheckCircleSolid } from "@medusajs/icons"
import { Container, Heading, Text, Input, Switch, Button, Label, Textarea, Badge } from "@medusajs/ui"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useState, useEffect } from "react"
import { ImageUploadField } from "../../components/image-upload-field"

export const config = defineRouteConfig({
  label: "Homepage Builder",
  icon: SquaresPlus,
})

const SECTION_TABS = [
  { key: "sections", label: "Layout & Order" },
  { key: "meetManuf", label: "Meet Manufacturers" },
  { key: "subHero", label: "Philosophy & Stats" },
  { key: "videoSection", label: "The Craft Banner" },
  { key: "masterpieces", label: "Masterpieces" },
  { key: "rugVisual", label: "AI Visualizer" },
  { key: "features", label: "Value Props" },
  { key: "shopSize", label: "Shop by Size" },
  { key: "shopMaterial", label: "Shop by Material" },
  { key: "story", label: "Story Tabs" },
  { key: "beginJourney", label: "Heritage & Contact" },
]

export default function HomepageBuilderPage() {
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState("sections")
  const [draft, setDraft] = useState<Record<string, any>>({})
  const [savedBanner, setSavedBanner] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ["admin-cms-homepage"],
    queryFn: async () => {
      const res = await fetch("/admin/cms?namespace=homepage")
      return res.json()
    },
  })

  useEffect(() => {
    if (data?.data) {
      setDraft(data.data)
    }
  }, [data])

  const saveMutation = useMutation({
    mutationFn: async ({ key, sectionData }: { key: string; sectionData: any }) => {
      const res = await fetch("/admin/cms", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          namespace: "homepage",
          key,
          title: SECTION_TABS.find((t) => t.key === key)?.label || key,
          data: sectionData,
        }),
      })
      return res.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-cms-homepage"] })
      setSavedBanner(true)
      setTimeout(() => setSavedBanner(false), 3000)
    },
  })

  const currentSection = draft[activeTab] || {}

  const updateCurrent = (patch: Record<string, any>) => {
    setDraft((prev) => ({
      ...prev,
      [activeTab]: {
        ...(prev[activeTab] || {}),
        ...patch,
      },
    }))
  }

  const moveSectionOrder = (index: number, dir: -1 | 1) => {
    const order = [...(currentSection.order || [])]
    const target = index + dir
    if (target < 0 || target >= order.length) return
    const temp = order[index]
    order[index] = order[target]
    order[target] = temp
    updateCurrent({ order })
  }

  const toggleSectionEnabled = (index: number) => {
    const order = [...(currentSection.order || [])]
    order[index] = { ...order[index], enabled: !order[index].enabled }
    updateCurrent({ order })
  }

  if (isLoading) {
    return (
      <Container className="p-8">
        <Text>Loading Homepage Builder...</Text>
      </Container>
    )
  }

  return (
    <div className="flex flex-col gap-6 pb-12">
      <Container className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <Heading level="h1">Homepage Builder</Heading>
          <Text className="text-ui-fg-subtle mt-1">
            Control section visibility, ordering, copy, stats, and imagery on your storefront homepage.
          </Text>
        </div>
        <div className="flex items-center gap-3">
          {savedBanner && (
            <Badge color="green" className="flex items-center gap-1">
              <CheckCircleSolid /> Saved to Storefront
            </Badge>
          )}
          <Button
            onClick={() => saveMutation.mutate({ key: activeTab, sectionData: currentSection })}
            isLoading={saveMutation.isPending}
          >
            Save {SECTION_TABS.find((t) => t.key === activeTab)?.label}
          </Button>
        </div>
      </Container>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar Tabs */}
        <Container className="lg:col-span-3 p-3 h-fit">
          <div className="flex flex-col gap-1">
            {SECTION_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`text-left px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                  activeTab === tab.key
                    ? "bg-ui-bg-interactive text-ui-fg-on-color"
                    : "text-ui-fg-subtle hover:bg-ui-bg-subtle-hover hover:text-ui-fg-base"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </Container>

        {/* Editor Panel */}
        <Container className="lg:col-span-9 p-6 space-y-6">
          {activeTab === "sections" && (
            <div className="space-y-4">
              <Heading level="h2">Section Order & Visibility</Heading>
              <Text className="text-ui-fg-subtle text-sm">
                Reorder sections or toggle them on/off. Changes take effect immediately on the homepage after saving.
              </Text>
              <div className="divide-y divide-ui-border-base border border-ui-border-base rounded-lg overflow-hidden">
                {(currentSection.order || []).map((sec: any, idx: number) => (
                  <div
                    key={sec.id}
                    className="flex items-center justify-between p-4 bg-ui-bg-base hover:bg-ui-bg-subtle/50"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono text-ui-fg-muted w-6">#{idx + 1}</span>
                      <span className="font-medium text-sm">{sec.label}</span>
                      {!sec.enabled && <Badge color="grey">Hidden</Badge>}
                    </div>
                    <div className="flex items-center gap-3">
                      <Button
                        size="small"
                        variant="secondary"
                        disabled={idx === 0}
                        onClick={() => moveSectionOrder(idx, -1)}
                      >
                        <ArrowUpMini />
                      </Button>
                      <Button
                        size="small"
                        variant="secondary"
                        disabled={idx === (currentSection.order || []).length - 1}
                        onClick={() => moveSectionOrder(idx, 1)}
                      >
                        <ArrowDownMini />
                      </Button>
                      <Switch
                        checked={sec.enabled !== false}
                        onCheckedChange={() => toggleSectionEnabled(idx)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "meetManuf" && (
            <div className="space-y-5">
              <Heading level="h2">Meet Manufacturers Directly</Heading>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Eyebrow</Label>
                  <Input
                    value={currentSection.eyebrow || ""}
                    onChange={(e) => updateCurrent({ eyebrow: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Heading</Label>
                  <Input
                    value={currentSection.heading || ""}
                    onChange={(e) => updateCurrent({ heading: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-4">
                <Label>Cards (4 Pillars)</Label>
                {(currentSection.cards || []).map((card: any, idx: number) => (
                  <div key={idx} className="p-4 border border-ui-border-base rounded-lg space-y-3 bg-ui-bg-subtle/30">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <Label className="text-xs">Title</Label>
                        <Input
                          value={card.title || ""}
                          onChange={(e) => {
                            const cards = [...currentSection.cards]
                            cards[idx] = { ...card, title: e.target.value }
                            updateCurrent({ cards })
                          }}
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Link Text</Label>
                        <Input
                          value={card.link || ""}
                          onChange={(e) => {
                            const cards = [...currentSection.cards]
                            cards[idx] = { ...card, link: e.target.value }
                            updateCurrent({ cards })
                          }}
                        />
                      </div>
                      <div>
                        <Label className="text-xs">Link URL</Label>
                        <Input
                          value={card.href || ""}
                          onChange={(e) => {
                            const cards = [...currentSection.cards]
                            cards[idx] = { ...card, href: e.target.value }
                            updateCurrent({ cards })
                          }}
                        />
                      </div>
                    </div>
                    <div>
                      <Label className="text-xs">Description</Label>
                      <Textarea
                        value={card.description || ""}
                        onChange={(e) => {
                          const cards = [...currentSection.cards]
                          cards[idx] = { ...card, description: e.target.value }
                          updateCurrent({ cards })
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "subHero" && (
            <div className="space-y-5">
              <Heading level="h2">Philosophy & Stats (SubHero)</Heading>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Eyebrow</Label>
                  <Input
                    value={currentSection.eyebrow || ""}
                    onChange={(e) => updateCurrent({ eyebrow: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Heading</Label>
                  <Input
                    value={currentSection.heading || ""}
                    onChange={(e) => updateCurrent({ heading: e.target.value })}
                  />
                </div>
                <div>
                  <Label>CTA Button Text</Label>
                  <Input
                    value={currentSection.ctaText || ""}
                    onChange={(e) => updateCurrent({ ctaText: e.target.value })}
                  />
                </div>
                <div>
                  <Label>CTA Link</Label>
                  <Input
                    value={currentSection.ctaHref || ""}
                    onChange={(e) => updateCurrent({ ctaHref: e.target.value })}
                  />
                </div>
              </div>
              <ImageUploadField
                label="Side Image"
                value={currentSection.image || ""}
                onChange={(url) => updateCurrent({ image: url })}
              />
              <div className="space-y-2">
                <Label>Paragraphs (one per block)</Label>
                {(currentSection.paragraphs || []).map((p: string, idx: number) => (
                  <Textarea
                    key={idx}
                    value={p}
                    onChange={(e) => {
                      const paragraphs = [...currentSection.paragraphs]
                      paragraphs[idx] = e.target.value
                      updateCurrent({ paragraphs })
                    }}
                  />
                ))}
              </div>
              <div className="space-y-3">
                <Label>Animated Counters</Label>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(currentSection.stats || []).map((stat: any, idx: number) => (
                    <div key={idx} className="p-3 border border-ui-border-base rounded grid grid-cols-3 gap-2">
                      <Input
                        type="number"
                        value={stat.value}
                        onChange={(e) => {
                          const stats = [...currentSection.stats]
                          stats[idx] = { ...stat, value: Number(e.target.value) }
                          updateCurrent({ stats })
                        }}
                      />
                      <Input
                        value={stat.suffix || ""}
                        placeholder="+"
                        onChange={(e) => {
                          const stats = [...currentSection.stats]
                          stats[idx] = { ...stat, suffix: e.target.value }
                          updateCurrent({ stats })
                        }}
                      />
                      <Input
                        value={stat.label || ""}
                        placeholder="Label"
                        onChange={(e) => {
                          const stats = [...currentSection.stats]
                          stats[idx] = { ...stat, label: e.target.value }
                          updateCurrent({ stats })
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === "videoSection" && (
            <div className="space-y-4">
              <Heading level="h2">The Craft Banner</Heading>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Eyebrow</Label>
                  <Input
                    value={currentSection.eyebrow || ""}
                    onChange={(e) => updateCurrent({ eyebrow: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Heading</Label>
                  <Input
                    value={currentSection.heading || ""}
                    onChange={(e) => updateCurrent({ heading: e.target.value })}
                  />
                </div>
                <div>
                  <Label>CTA Text</Label>
                  <Input
                    value={currentSection.ctaText || ""}
                    onChange={(e) => updateCurrent({ ctaText: e.target.value })}
                  />
                </div>
                <div>
                  <Label>CTA Link</Label>
                  <Input
                    value={currentSection.ctaHref || ""}
                    onChange={(e) => updateCurrent({ ctaHref: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label>Description</Label>
                <Textarea
                  value={currentSection.description || ""}
                  onChange={(e) => updateCurrent({ description: e.target.value })}
                />
              </div>
              <ImageUploadField
                label="Background Image"
                value={currentSection.backgroundImage || ""}
                onChange={(url) => updateCurrent({ backgroundImage: url })}
              />
            </div>
          )}

          {activeTab === "masterpieces" && (
            <div className="space-y-4">
              <Heading level="h2">Masterpieces Collection Section</Heading>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Tag / Eyebrow</Label>
                  <Input
                    value={currentSection.tag || ""}
                    onChange={(e) => updateCurrent({ tag: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Heading</Label>
                  <Input
                    value={currentSection.heading || ""}
                    onChange={(e) => updateCurrent({ heading: e.target.value })}
                  />
                </div>
                <div>
                  <Label>View All Button Text</Label>
                  <Input
                    value={currentSection.viewAllText || ""}
                    onChange={(e) => updateCurrent({ viewAllText: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Filter Tabs (comma-separated)</Label>
                  <Input
                    value={(currentSection.categories || []).join(", ")}
                    onChange={(e) =>
                      updateCurrent({
                        categories: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                      })
                    }
                  />
                </div>
              </div>
              <div>
                <Label>Description</Label>
                <Textarea
                  value={currentSection.description || ""}
                  onChange={(e) => updateCurrent({ description: e.target.value })}
                />
              </div>
            </div>
          )}

          {activeTab === "rugVisual" && (
            <div className="space-y-4">
              <Heading level="h2">AI Rug Visualizer Showcase</Heading>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Eyebrow</Label>
                  <Input
                    value={currentSection.eyebrow || ""}
                    onChange={(e) => updateCurrent({ eyebrow: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Heading</Label>
                  <Input
                    value={currentSection.heading || ""}
                    onChange={(e) => updateCurrent({ heading: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Primary Button Text</Label>
                  <Input
                    value={currentSection.primaryBtnText || ""}
                    onChange={(e) => updateCurrent({ primaryBtnText: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Primary Button Link</Label>
                  <Input
                    value={currentSection.primaryBtnHref || ""}
                    onChange={(e) => updateCurrent({ primaryBtnHref: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Secondary Button Text</Label>
                  <Input
                    value={currentSection.secondaryBtnText || ""}
                    onChange={(e) => updateCurrent({ secondaryBtnText: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Secondary Button Link</Label>
                  <Input
                    value={currentSection.secondaryBtnHref || ""}
                    onChange={(e) => updateCurrent({ secondaryBtnHref: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label>Description</Label>
                <Textarea
                  value={currentSection.description || ""}
                  onChange={(e) => updateCurrent({ description: e.target.value })}
                />
              </div>
            </div>
          )}

          {activeTab === "features" && (
            <div className="space-y-4">
              <Heading level="h2">Value Propositions</Heading>
              {(currentSection.items || []).map((item: any, idx: number) => (
                <div key={idx} className="p-4 border border-ui-border-base rounded-lg space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs">Title</Label>
                      <Input
                        value={item.title || ""}
                        onChange={(e) => {
                          const items = [...currentSection.items]
                          items[idx] = { ...item, title: e.target.value }
                          updateCurrent({ items })
                        }}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Icon (Truck, ShieldCheck, Leaf, Heart)</Label>
                      <Input
                        value={item.icon || ""}
                        onChange={(e) => {
                          const items = [...currentSection.items]
                          items[idx] = { ...item, icon: e.target.value }
                          updateCurrent({ items })
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs">Description</Label>
                    <Textarea
                      value={item.description || ""}
                      onChange={(e) => {
                        const items = [...currentSection.items]
                        items[idx] = { ...item, description: e.target.value }
                        updateCurrent({ items })
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "shopSize" && (
            <div className="space-y-4">
              <Heading level="h2">Shop by Size</Heading>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Eyebrow</Label>
                  <Input
                    value={currentSection.eyebrow || ""}
                    onChange={(e) => updateCurrent({ eyebrow: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Heading</Label>
                  <Input
                    value={currentSection.heading || ""}
                    onChange={(e) => updateCurrent({ heading: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label>Sizes (comma-separated, e.g., 3x5, 4x6, 8x10)</Label>
                <Input
                  value={(currentSection.sizes || []).join(", ")}
                  onChange={(e) =>
                    updateCurrent({
                      sizes: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                    })
                  }
                />
              </div>
            </div>
          )}

          {activeTab === "shopMaterial" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Heading level="h2">Shop by Material</Heading>
                <Button
                  size="small"
                  variant="secondary"
                  onClick={() =>
                    updateCurrent({
                      materials: [
                        ...(currentSection.materials || []),
                        { name: "New Material", image: "/handmade.png", description: "" },
                      ],
                    })
                  }
                >
                  <Plus /> Add Material
                </Button>
              </div>
              {(currentSection.materials || []).map((mat: any, idx: number) => (
                <div key={idx} className="p-4 border border-ui-border-base rounded-lg space-y-3">
                  <div className="flex items-center justify-between">
                    <Input
                      className="max-w-xs"
                      value={mat.name || ""}
                      onChange={(e) => {
                        const materials = [...currentSection.materials]
                        materials[idx] = { ...mat, name: e.target.value }
                        updateCurrent({ materials })
                      }}
                    />
                    <Button
                      size="small"
                      variant="danger"
                      onClick={() => {
                        const materials = currentSection.materials.filter((_: any, i: number) => i !== idx)
                        updateCurrent({ materials })
                      }}
                    >
                      <Trash />
                    </Button>
                  </div>
                  <ImageUploadField
                    label="Card Image"
                    value={mat.image || ""}
                    onChange={(url) => {
                      const materials = [...currentSection.materials]
                      materials[idx] = { ...mat, image: url }
                      updateCurrent({ materials })
                    }}
                  />
                  <Textarea
                    value={mat.description || ""}
                    onChange={(e) => {
                      const materials = [...currentSection.materials]
                      materials[idx] = { ...mat, description: e.target.value }
                      updateCurrent({ materials })
                    }}
                  />
                </div>
              ))}
            </div>
          )}

          {activeTab === "story" && (
            <div className="space-y-4">
              <Heading level="h2">Discover Our Story (Interactive Tabs)</Heading>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label>Eyebrow</Label>
                  <Input
                    value={currentSection.eyebrow || ""}
                    onChange={(e) => updateCurrent({ eyebrow: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Heading</Label>
                  <Input
                    value={currentSection.heading || ""}
                    onChange={(e) => updateCurrent({ heading: e.target.value })}
                  />
                </div>
              </div>
              {(currentSection.tabs || []).map((tab: any, idx: number) => (
                <div key={idx} className="p-4 border border-ui-border-base rounded-lg space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <Label className="text-xs">Tab Label</Label>
                      <Input
                        value={tab.key || ""}
                        onChange={(e) => {
                          const tabs = [...currentSection.tabs]
                          tabs[idx] = { ...tab, key: e.target.value }
                          updateCurrent({ tabs })
                        }}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Content Title</Label>
                      <Input
                        value={tab.title || ""}
                        onChange={(e) => {
                          const tabs = [...currentSection.tabs]
                          tabs[idx] = { ...tab, title: e.target.value }
                          updateCurrent({ tabs })
                        }}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Learn More Link</Label>
                      <Input
                        value={tab.href || ""}
                        onChange={(e) => {
                          const tabs = [...currentSection.tabs]
                          tabs[idx] = { ...tab, href: e.target.value }
                          updateCurrent({ tabs })
                        }}
                      />
                    </div>
                  </div>
                  <Textarea
                    value={tab.content || ""}
                    onChange={(e) => {
                      const tabs = [...currentSection.tabs]
                      tabs[idx] = { ...tab, content: e.target.value }
                      updateCurrent({ tabs })
                    }}
                  />
                  <ImageUploadField
                    label="Tab Image"
                    value={tab.image || ""}
                    onChange={(url) => {
                      const tabs = [...currentSection.tabs]
                      tabs[idx] = { ...tab, image: url }
                      updateCurrent({ tabs })
                    }}
                  />
                </div>
              ))}
            </div>
          )}

          {activeTab === "beginJourney" && (
            <div className="space-y-6">
              <Heading level="h2">Heritage Split Blocks & Contact Section</Heading>
              {(currentSection.aboutSections || []).map((sec: any, idx: number) => (
                <div key={idx} className="p-4 border border-ui-border-base rounded-lg space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <Label className="text-xs">Tag</Label>
                      <Input
                        value={sec.tag || ""}
                        onChange={(e) => {
                          const aboutSections = [...currentSection.aboutSections]
                          aboutSections[idx] = { ...sec, tag: e.target.value }
                          updateCurrent({ aboutSections })
                        }}
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Heading</Label>
                      <Input
                        value={sec.heading || ""}
                        onChange={(e) => {
                          const aboutSections = [...currentSection.aboutSections]
                          aboutSections[idx] = { ...sec, heading: e.target.value }
                          updateCurrent({ aboutSections })
                        }}
                      />
                    </div>
                  </div>
                  {sec.quote !== undefined && (
                    <div>
                      <Label className="text-xs">Quote</Label>
                      <Textarea
                        value={sec.quote || ""}
                        onChange={(e) => {
                          const aboutSections = [...currentSection.aboutSections]
                          aboutSections[idx] = { ...sec, quote: e.target.value }
                          updateCurrent({ aboutSections })
                        }}
                      />
                    </div>
                  )}
                  <ImageUploadField
                    label="Section Image"
                    value={sec.image || ""}
                    onChange={(url) => {
                      const aboutSections = [...currentSection.aboutSections]
                      aboutSections[idx] = { ...sec, image: url }
                      updateCurrent({ aboutSections })
                    }}
                  />
                </div>
              ))}

              <div className="p-4 border border-ui-border-base rounded-lg space-y-3">
                <Heading level="h3">Begin Your Journey Contact Block</Heading>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs">Heading</Label>
                    <Input
                      value={currentSection.contact?.heading || ""}
                      onChange={(e) =>
                        updateCurrent({ contact: { ...currentSection.contact, heading: e.target.value } })
                      }
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Showroom Location</Label>
                    <Input
                      value={currentSection.contact?.location || ""}
                      onChange={(e) =>
                        updateCurrent({ contact: { ...currentSection.contact, location: e.target.value } })
                      }
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Email</Label>
                    <Input
                      value={currentSection.contact?.email || ""}
                      onChange={(e) =>
                        updateCurrent({ contact: { ...currentSection.contact, email: e.target.value } })
                      }
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Phone</Label>
                    <Input
                      value={currentSection.contact?.phone || ""}
                      onChange={(e) =>
                        updateCurrent({ contact: { ...currentSection.contact, phone: e.target.value } })
                      }
                    />
                  </div>
                </div>
                <div>
                  <Label className="text-xs">Description</Label>
                  <Textarea
                    value={currentSection.contact?.description || ""}
                    onChange={(e) =>
                      updateCurrent({ contact: { ...currentSection.contact, description: e.target.value } })
                    }
                  />
                </div>
                <ImageUploadField
                  label="Background Image"
                  value={currentSection.contact?.backgroundImage || ""}
                  onChange={(url) =>
                    updateCurrent({ contact: { ...currentSection.contact, backgroundImage: url } })
                  }
                />
              </div>
            </div>
          )}
        </Container>
      </div>
    </div>
  )
}

