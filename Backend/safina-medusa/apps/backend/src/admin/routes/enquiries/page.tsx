import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Envelope, Trash } from "@medusajs/icons"
import { Container, Heading, Text, Badge, Button, Select, Table } from "@medusajs/ui"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

export const config = defineRouteConfig({
  label: "Enquiries & Quotes",
  icon: Envelope,
})

const STATUS_COLORS: Record<string, "orange" | "blue" | "green" | "grey"> = {
  New: "orange",
  "In Progress": "blue",
  Quoted: "green",
  Closed: "grey",
}

export default function EnquiriesAdminPage() {
  const queryClient = useQueryClient()
  const [filterType, setFilterType] = useState("all")

  const { data, isLoading } = useQuery({
    queryKey: ["admin-leads", filterType],
    queryFn: async () => {
      const res = await fetch(`/admin/leads?type=${filterType}`)
      return res.json()
    },
  })

  const leads = data?.leads || []

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const res = await fetch("/admin/leads", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      })
      return res.json()
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-leads"] }),
  })

  const deleteLead = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/admin/leads?id=${id}`, { method: "DELETE" })
      return res.json()
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-leads"] }),
  })

  const exportCsv = () => {
    const header = ["Type", "Status", "Name", "Email", "Phone", "Subject", "Message", "Date"]
    const rows = leads.map((l: any) => [
      l.type,
      l.status,
      l.name || "",
      l.email,
      l.phone || "",
      l.subject || "",
      (l.message || "").replace(/"/g, '""'),
      l.created_at || "",
    ])
    const csv = [header, ...rows].map((r) => r.map((c: any) => `"${c}"`).join(",")).join("\n")
    const blob = new Blob([csv], { type: "text/csv" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `safina-${filterType}-leads.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-col gap-6 pb-12">
      <Container className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <Heading level="h1">Enquiries, Quotes & Newsletter</Heading>
          <Text className="text-ui-fg-subtle mt-1">
            Centralized inbox for website contact forms, Rug Studio bespoke quotes, and newsletter subscribers.
          </Text>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { id: "all", label: "All" },
            { id: "contact", label: "Contact Enquiries" },
            { id: "quote", label: "Rug Studio Quotes" },
            { id: "newsletter", label: "Newsletter" },
          ].map((t) => (
            <Button
              key={t.id}
              size="small"
              variant={filterType === t.id ? "primary" : "secondary"}
              onClick={() => setFilterType(t.id)}
            >
              {t.label}
            </Button>
          ))}
          <Button size="small" variant="secondary" onClick={exportCsv} disabled={leads.length === 0}>
            Export CSV
          </Button>
        </div>
      </Container>

      <Container className="p-6">
        {isLoading ? (
          <Text>Loading submissions...</Text>
        ) : leads.length === 0 ? (
          <Text className="text-ui-fg-subtle">No submissions recorded yet.</Text>
        ) : (
          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>Type</Table.HeaderCell>
                <Table.HeaderCell>Contact</Table.HeaderCell>
                <Table.HeaderCell>Details</Table.HeaderCell>
                <Table.HeaderCell>Status</Table.HeaderCell>
                <Table.HeaderCell>Date</Table.HeaderCell>
                <Table.HeaderCell></Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {leads.map((lead: any) => (
                <Table.Row key={lead.id}>
                  <Table.Cell>
                    <Badge color={lead.type === "quote" ? "purple" : lead.type === "newsletter" ? "blue" : "grey"}>
                      {lead.type}
                    </Badge>
                  </Table.Cell>
                  <Table.Cell>
                    <div className="font-medium text-sm">{lead.name || "Subscriber"}</div>
                    <div className="text-xs text-ui-fg-subtle">{lead.email}</div>
                    {lead.phone && <div className="text-xs text-ui-fg-subtle">{lead.phone}</div>}
                  </Table.Cell>
                  <Table.Cell className="max-w-md">
                    {lead.subject && <div className="font-medium text-xs mb-1">{lead.subject}</div>}
                    {lead.message && <div className="text-xs text-ui-fg-subtle line-clamp-2">{lead.message}</div>}
                    {lead.payload?.design?.dimensions?.formatted && (
                      <div className="text-[11px] text-ui-fg-muted mt-1">
                        Dimensions: {lead.payload.design.dimensions.formatted} • Material:{" "}
                        {lead.payload.design.materialPreference || "Standard"}
                      </div>
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    <div className="flex items-center gap-2">
                      <Badge color={STATUS_COLORS[lead.status] || "grey"}>{lead.status}</Badge>
                      <Select
                        value={lead.status}
                        onValueChange={(val) => updateStatus.mutate({ id: lead.id, status: val })}
                      >
                        <Select.Trigger className="w-32">
                          <Select.Value />
                        </Select.Trigger>
                        <Select.Content>
                          <Select.Item value="New">New</Select.Item>
                          <Select.Item value="In Progress">In Progress</Select.Item>
                          <Select.Item value="Quoted">Quoted</Select.Item>
                          <Select.Item value="Closed">Closed</Select.Item>
                        </Select.Content>
                      </Select>
                    </div>
                  </Table.Cell>
                  <Table.Cell className="text-xs text-ui-fg-subtle">
                    {lead.created_at ? new Date(lead.created_at).toLocaleDateString() : "-"}
                  </Table.Cell>
                  <Table.Cell>
                    <Button
                      size="small"
                      variant="danger"
                      onClick={() => deleteLead.mutate(lead.id)}
                    >
                      <Trash />
                    </Button>
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        )}
      </Container>
    </div>
  )
}

