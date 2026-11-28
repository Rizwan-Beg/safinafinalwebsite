import { defineRouteConfig } from "@medusajs/admin-sdk"
import { QuestionMarkCircle, Plus, Trash, ArrowUpMini, ArrowDownMini } from "@medusajs/icons"
import { Container, Heading, Text, Input, Switch, Button, Label, Textarea, Badge } from "@medusajs/ui"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { ImageUploadField } from "../../components/image-upload-field"

export const config = defineRouteConfig({
  label: "FAQs & Guides",
  icon: QuestionMarkCircle,
})

export default function FaqsGuidesAdminPage() {
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<"faqs" | "guides">("faqs")

  // FAQ form state
  const [newFaq, setNewFaq] = useState({ question: "", answer: "", category: "General" })
  const [editingFaq, setEditingFaq] = useState<any>(null)

  // Guide form state
  const [newChapter, setNewChapter] = useState({ title: "", hero_image: "", layouts: [] as any[] })
  const [editingChapter, setEditingChapter] = useState<any>(null)

  const { data: faqData } = useQuery({
    queryKey: ["admin-faqs"],
    queryFn: async () => (await fetch("/admin/faqs")).json(),
  })

  const { data: guideData } = useQuery({
    queryKey: ["admin-guides"],
    queryFn: async () => (await fetch("/admin/guides")).json(),
  })

  const faqs = faqData?.faqs || []
  const chapters = guideData?.chapters || []

  const faqMutate = useMutation({
    mutationFn: async ({ method, body, query }: { method: string; body?: any; query?: string }) => {
      const res = await fetch(`/admin/faqs${query || ""}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      })
      return res.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-faqs"] })
      setEditingFaq(null)
    },
  })

  const guideMutate = useMutation({
    mutationFn: async ({ method, body, query }: { method: string; body?: any; query?: string }) => {
      const res = await fetch(`/admin/guides${query || ""}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      })
      return res.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-guides"] })
      setEditingChapter(null)
    },
  })

  const moveFaq = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= faqs.length) return
    const reordered = [...faqs]
    const tmp = reordered[idx]
    reordered[idx] = reordered[target]
    reordered[target] = tmp
    faqMutate.mutate({
      method: "PUT",
      body: { items: reordered.map((f, i) => ({ id: f.id, sort_order: i })) },
    })
  }

  return (
    <div className="flex flex-col gap-6 pb-12">
      <Container className="p-6 flex items-center justify-between">
        <div>
          <Heading level="h1">FAQs & Buying Guide Manager</Heading>
          <Text className="text-ui-fg-subtle mt-1">
            Add, edit, reorder, or toggle FAQs and Room Buying Guide chapters without touching code.
          </Text>
        </div>
        <div className="flex gap-2">
          <Button variant={tab === "faqs" ? "primary" : "secondary"} onClick={() => setTab("faqs")}>
            FAQs ({faqs.length})
          </Button>
          <Button variant={tab === "guides" ? "primary" : "secondary"} onClick={() => setTab("guides")}>
            Buying Guide ({chapters.length})
          </Button>
        </div>
      </Container>

      {tab === "faqs" && (
        <div className="space-y-6">
          <Container className="p-6 space-y-4">
            <Heading level="h2">{editingFaq ? "Edit FAQ" : "Add New FAQ"}</Heading>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <Label>Question</Label>
                <Input
                  value={editingFaq ? editingFaq.question : newFaq.question}
                  onChange={(e) =>
                    editingFaq
                      ? setEditingFaq({ ...editingFaq, question: e.target.value })
                      : setNewFaq({ ...newFaq, question: e.target.value })
                  }
                  placeholder="e.g., How do I measure my room for a rug?"
                />
              </div>
              <div>
                <Label>Category</Label>
                <Input
                  value={editingFaq ? editingFaq.category : newFaq.category}
                  onChange={(e) =>
                    editingFaq
                      ? setEditingFaq({ ...editingFaq, category: e.target.value })
                      : setNewFaq({ ...newFaq, category: e.target.value })
                  }
                />
              </div>
            </div>
            <div>
              <Label>Answer</Label>
              <Textarea
                rows={3}
                value={editingFaq ? editingFaq.answer : newFaq.answer}
                onChange={(e) =>
                  editingFaq
                    ? setEditingFaq({ ...editingFaq, answer: e.target.value })
                    : setNewFaq({ ...newFaq, answer: e.target.value })
                }
              />
            </div>
            <div className="flex gap-2">
              {editingFaq ? (
                <>
                  <Button onClick={() => faqMutate.mutate({ method: "PUT", body: editingFaq })}>
                    Update FAQ
                  </Button>
                  <Button variant="secondary" onClick={() => setEditingFaq(null)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button
                  onClick={() => {
                    if (!newFaq.question.trim() || !newFaq.answer.trim()) return
                    faqMutate.mutate({ method: "POST", body: newFaq })
                    setNewFaq({ question: "", answer: "", category: "General" })
                  }}
                >
                  <Plus /> Add FAQ
                </Button>
              )}
            </div>
          </Container>

          <Container className="p-6 space-y-3">
            <Heading level="h2">All FAQs</Heading>
            <div className="divide-y divide-ui-border-base border border-ui-border-base rounded-lg">
              {faqs.map((faq: any, idx: number) => (
                <div key={faq.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1 flex-1">
                    <div className="flex items-center gap-2">
                      <Badge color="blue">{faq.category}</Badge>
                      {!faq.is_active && <Badge color="grey">Hidden</Badge>}
                      <span className="font-medium text-sm">{faq.question}</span>
                    </div>
                    <Text className="text-ui-fg-subtle text-xs line-clamp-2">{faq.answer}</Text>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button size="small" variant="secondary" disabled={idx === 0} onClick={() => moveFaq(idx, -1)}>
                      <ArrowUpMini />
                    </Button>
                    <Button
                      size="small"
                      variant="secondary"
                      disabled={idx === faqs.length - 1}
                      onClick={() => moveFaq(idx, 1)}
                    >
                      <ArrowDownMini />
                    </Button>
                    <Switch
                      checked={faq.is_active !== false}
                      onCheckedChange={(checked) =>
                        faqMutate.mutate({ method: "PUT", body: { id: faq.id, is_active: checked } })
                      }
                    />
                    <Button size="small" variant="secondary" onClick={() => setEditingFaq(faq)}>
                      Edit
                    </Button>
                    <Button
                      size="small"
                      variant="danger"
                      onClick={() => faqMutate.mutate({ method: "DELETE", query: `?id=${faq.id}` })}
                    >
                      <Trash />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Container>
        </div>
      )}

      {tab === "guides" && (
        <div className="space-y-6">
          <Container className="p-6 space-y-4">
            <Heading level="h2">{editingChapter ? `Edit Chapter: ${editingChapter.title}` : "Add Room Chapter"}</Heading>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label>Room / Chapter Title</Label>
                <Input
                  value={editingChapter ? editingChapter.title : newChapter.title}
                  onChange={(e) =>
                    editingChapter
                      ? setEditingChapter({ ...editingChapter, title: e.target.value })
                      : setNewChapter({ ...newChapter, title: e.target.value })
                  }
                  placeholder="e.g., Hallway & Runners"
                />
              </div>
              <ImageUploadField
                label="Hero Image"
                value={editingChapter ? editingChapter.hero_image : newChapter.hero_image}
                onChange={(url) =>
                  editingChapter
                    ? setEditingChapter({ ...editingChapter, hero_image: url })
                    : setNewChapter({ ...newChapter, hero_image: url })
                }
              />
            </div>

            {editingChapter && (
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <Label>Room Layouts</Label>
                  <Button
                    size="small"
                    variant="secondary"
                    onClick={() =>
                      setEditingChapter({
                        ...editingChapter,
                        layouts: [
                          ...(editingChapter.layouts || []),
                          { title: "New Layout", image: "", description: "" },
                        ],
                      })
                    }
                  >
                    <Plus /> Add Layout
                  </Button>
                </div>
                {(editingChapter.layouts || []).map((layout: any, idx: number) => (
                  <div key={idx} className="p-4 border border-ui-border-base rounded-lg space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <Input
                        value={layout.title}
                        onChange={(e) => {
                          const layouts = [...editingChapter.layouts]
                          layouts[idx] = { ...layout, title: e.target.value }
                          setEditingChapter({ ...editingChapter, layouts })
                        }}
                      />
                      <Button
                        size="small"
                        variant="danger"
                        onClick={() => {
                          const layouts = editingChapter.layouts.filter((_: any, i: number) => i !== idx)
                          setEditingChapter({ ...editingChapter, layouts })
                        }}
                      >
                        <Trash />
                      </Button>
                    </div>
                    <ImageUploadField
                      label="Layout Diagram Image"
                      value={layout.image || ""}
                      onChange={(url) => {
                        const layouts = [...editingChapter.layouts]
                        layouts[idx] = { ...layout, image: url }
                        setEditingChapter({ ...editingChapter, layouts })
                      }}
                    />
                    <Textarea
                      value={layout.description || ""}
                      onChange={(e) => {
                        const layouts = [...editingChapter.layouts]
                        layouts[idx] = { ...layout, description: e.target.value }
                        setEditingChapter({ ...editingChapter, layouts })
                      }}
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              {editingChapter ? (
                <>
                  <Button onClick={() => guideMutate.mutate({ method: "PUT", body: editingChapter })}>
                    Save Chapter
                  </Button>
                  <Button variant="secondary" onClick={() => setEditingChapter(null)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button
                  onClick={() => {
                    if (!newChapter.title.trim()) return
                    guideMutate.mutate({ method: "POST", body: newChapter })
                    setNewChapter({ title: "", hero_image: "", layouts: [] })
                  }}
                >
                  <Plus /> Create Chapter
                </Button>
              )}
            </div>
          </Container>

          <Container className="p-6 space-y-3">
            <Heading level="h2">Room Guide Chapters</Heading>
            <div className="divide-y divide-ui-border-base border border-ui-border-base rounded-lg">
              {chapters.map((ch: any) => (
                <div key={ch.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    {ch.hero_image && (
                      <img src={ch.hero_image} alt={ch.title} className="w-16 h-12 object-cover rounded" />
                    )}
                    <div>
                      <div className="font-medium text-sm flex items-center gap-2">
                        {ch.title}
                        {!ch.is_active && <Badge color="grey">Hidden</Badge>}
                      </div>
                      <Text className="text-xs text-ui-fg-subtle">
                        {(ch.layouts || []).length} layout(s)
                      </Text>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch
                      checked={ch.is_active !== false}
                      onCheckedChange={(checked) =>
                        guideMutate.mutate({ method: "PUT", body: { id: ch.id, is_active: checked } })
                      }
                    />
                    <Button size="small" variant="secondary" onClick={() => setEditingChapter(ch)}>
                      Edit Layouts
                    </Button>
                    <Button
                      size="small"
                      variant="danger"
                      onClick={() => guideMutate.mutate({ method: "DELETE", query: `?id=${ch.id}` })}
                    >
                      <Trash />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Container>
        </div>
      )}
    </div>
  )
}

