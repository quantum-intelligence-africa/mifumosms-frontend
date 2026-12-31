import { useState, useEffect } from "react";
// `jspdf` is loaded lazily inside downloadReceipt so the ~540 kB (158 kB gzip) PDF
// bundle only downloads when a user actually downloads a receipt, not on page load.
import {
  Download,
  FileText,
  Filter,
  Calendar,
  CreditCard,
  CheckCircle2,
  Clock,
  XCircle,
  Search,
  Eye,
  RefreshCw,
  Loader2,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  Package,
  DollarSign,
  Activity
} from "lucide-react";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { csvCell, downloadCsv } from "@/lib/analyticsApi";
import { useToast } from "@/hooks/use-toast";
import { useSMSBilling } from "@/hooks/useSMSBilling";
import { usePurchaseHistory, PurchaseRecord } from "@/hooks/usePurchaseHistory";
import { useLanguage } from "@/hooks/useLanguage";

import { appLocale } from "@/utils/appLocale";
const PurchaseHistory = () => {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const isMobile = useIsMobile();
  const { toast } = useToast();
  const { t } = useLanguage();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedTransaction, setSelectedTransaction] = useState<{
    id: string;
    invoice_number: string;
    package_name: string;
    credits: number;
    amount: number;
    unit_price?: number;
    payment_method?: string;
    payment_method_display?: string;
    status: string;
    created_at: string;
    completed_at?: string | null;
  } | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Use unified purchase history hook - fetches from /api/billing/sms/purchases/history/
  const {
    purchases,
    pagination,
    isLoading,
    error,
    fetchPurchaseHistory,
    goToPage,
    refresh
  } = usePurchaseHistory();

  // Use SMS Billing hook for purchase stats only
  const {
    purchaseStats
  } = useSMSBilling();

  // Load purchase history on component mount
  useEffect(() => {
    fetchPurchaseHistory({
      page: currentPage,
      page_size: pageSize,
      status: statusFilter === "all" ? undefined : statusFilter
    });
  }, [currentPage, pageSize, statusFilter, fetchPurchaseHistory]);

  // Filter purchases based on search (client-side filtering for invoice number)
  const filteredPurchases = (purchases || []).filter(purchase => {
    return searchQuery === "" ||
      purchase.invoice_number?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      purchase.package_name?.toLowerCase().includes(searchQuery.toLowerCase());
  });

  // Saves the purchases on screen (current page and filters) as a spreadsheet file. The button used to do nothing.
  const exportCsv = () => {
    const rows: Array<Array<string | number | null | undefined>> = [
      ["invoice_number", "package", "credits", "amount_tzs", "unit_price", "payment_method", "status", "created_at"],
      ...filteredPurchases.map((p) => [p.invoice_number, p.package_name, p.credits, p.amount, p.unit_price, p.payment_method, p.status, p.created_at]),
    ];
    downloadCsv(`senda-purchases-${new Date().toISOString().slice(0, 10)}.csv`, rows.map((r) => r.map(csvCell).join(",")).join("\r\n"));
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed":
        return <CheckCircle2 className="w-4 h-4 text-green-600" />;
      case "pending":
        return <Clock className="w-4 h-4 text-yellow-600" />;
      case "failed":
        return <XCircle className="w-4 h-4 text-red-600" />;
      case "cancelled":
        return <XCircle className="w-4 h-4 text-gray-600" />;
      default:
        return <Activity className="w-4 h-4 text-gray-600" />;
    }
  };

  const getStatusBadge = (status: string) => {
    return (
      <Badge variant={getStatusBadgeVariant(status)} className="capitalize">
        {getStatusIcon(status)}
        <span className="ml-1">{status}</span>
      </Badge>
    );
  };

  const viewDetails = (purchase: {
    id: string;
    invoice_number: string;
    package_name: string;
    credits: number;
    amount: number;
    status: string;
    created_at: string;
    completed_at?: string | null;
  }) => {
    setSelectedTransaction(purchase);
    setShowDetails(true);
  };

  const getStatusBadgeVariant = (status: string): "default" | "secondary" | "outline" | "destructive" => {
    const variants: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
      'completed': 'default',
      'pending': 'secondary',
      'failed': 'destructive',
      'cancelled': 'outline',
    };
    return variants[status] || 'outline';
  };

  const formatDate = (dateString: string): string => {
    try {
      return new Date(dateString).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (error) {
      return dateString;
    }
  };

  // Format large numbers to K, M, B format
  const formatCompactNumber = (num: number): string => {
    if (num >= 1000000) {
      return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    }
    if (num >= 1000) {
      return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
    }
    return num.toString();
  };

  // Format amount with commas and M suffix for millions
  const formatAmount = (num: number): string => {
    if (num >= 1000000) {
      return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    }
    return Math.floor(num).toLocaleString(appLocale());
  };

  // Handle receipt download - generates secure PDF
  const downloadReceipt = async (purchase: Omit<PurchaseRecord, 'unit_price' | 'payment_method' | 'completed_at'> & { unit_price?: number; payment_method?: string; completed_at?: string | null }) => {
    try {
      if (!purchase || !purchase.invoice_number) {
        toast({
          title: t("pg.Settings.0001"),
          description: t("pg.PurchaseHistory.0812"),
          variant: 'destructive'
        });
        return;
      }

      // Create PDF document (jspdf loaded on demand to keep it out of the page bundle)
      const { default: jsPDF } = await import('jspdf');
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      // Set colors and fonts
      const primaryColor = [59, 130, 246]; // blue-500
      const textColor = [0, 0, 0];
      const subtleColor = [107, 114, 128]; // gray-500

      // Header
      doc.setFillColor(...(primaryColor as [number, number, number]));
      doc.rect(0, 0, 210, 40, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFontSize(28);
      doc.setFont('helvetica', 'bold');
      doc.text('RECEIPT', 20, 25);

      // Reset text color
      doc.setTextColor(...(textColor as [number, number, number]));

      // Company info section
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text('SENDA Service', 20, 50);
      doc.setTextColor(...(subtleColor as [number, number, number]));
      doc.setFontSize(9);
      doc.text('SMS Billing & Purchase Records', 20, 56);
      doc.text('Generated on: ' + new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), 20, 62);

      // Divider line
      doc.setDrawColor(200, 200, 200);
      doc.line(20, 68, 190, 68);

      // Transaction details
      let yPosition = 78;
      doc.setTextColor(...(textColor as [number, number, number]));
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('Transaction Details', 20, yPosition);

      yPosition += 8;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...(textColor as [number, number, number]));

      // Details in rows
      const detailsData = [
        { label: 'Invoice Number:', value: purchase.invoice_number },
        { label: 'Transaction Date:', value: formatDate(purchase.created_at) },
        { label: 'Status:', value: purchase.status.charAt(0).toUpperCase() + purchase.status.slice(1) },
        { label: 'Package:', value: purchase.package_name || 'N/A' }
      ];

      detailsData.forEach((detail) => {
        doc.setFont('helvetica', 'bold');
        doc.text(detail.label, 20, yPosition);
        doc.setFont('helvetica', 'normal');
        doc.text(detail.value, 80, yPosition);
        yPosition += 6;
      });

      // Divider
      yPosition += 2;
      doc.setDrawColor(200, 200, 200);
      doc.line(20, yPosition, 190, yPosition);

      // Purchase details
      yPosition += 8;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('Purchase Details', 20, yPosition);

      yPosition += 8;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);

      const purchaseData = [
        { label: 'SMS Credits:', value: (purchase.credits || 0).toLocaleString(appLocale()) + ' SMS' },
        { label: 'Unit Price:', value: 'TZS ' + (purchase.unit_price || 0).toLocaleString(appLocale()) + '/SMS' },
        { label: 'Payment Method:', value: purchase.payment_method || 'N/A' }
      ];

      purchaseData.forEach((detail) => {
        doc.setFont('helvetica', 'bold');
        doc.text(detail.label, 20, yPosition);
        doc.setFont('helvetica', 'normal');
        doc.text(detail.value, 80, yPosition);
        yPosition += 6;
      });

      // Total amount section
      yPosition += 4;
      doc.setDrawColor(...(primaryColor as [number, number, number]));
      doc.setLineWidth(0.8);
      doc.line(20, yPosition, 190, yPosition);

      yPosition += 10;
      doc.setFillColor(245, 247, 250); // light blue background
      doc.rect(20, yPosition - 5, 170, 15, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...(primaryColor as [number, number, number]));
      doc.text('TOTAL AMOUNT', 20, yPosition + 2);

      doc.setFontSize(14);
      doc.text('TZS ' + Number(purchase.amount || 0).toLocaleString(appLocale()), 150, yPosition + 2, { align: 'right' });

      // Footer
      yPosition = 250;
      doc.setTextColor(...(subtleColor as [number, number, number]));
      doc.setFontSize(8);
      doc.setFont('helvetica', 'normal');
      doc.text('This is an official receipt from SENDA Service.', 105, yPosition, { align: 'center' });
      doc.text('For support, visit our website or contact our customer service.', 105, yPosition + 5, { align: 'center' });
      doc.setTextColor(220, 38, 38);
      doc.text('This document is read-only and cannot be modified.', 105, yPosition + 12, { align: 'center' });

      // Add timestamp for authenticity
      doc.setFontSize(7);
      doc.setTextColor(180, 180, 180);
      doc.text('Receipt ID: ' + purchase.invoice_number.replace(/\//g, '-') + ' | Generated: ' + new Date().toISOString(), 105, 283, { align: 'center' });

      // Save PDF
      const fileName = `Receipt_${purchase.invoice_number.replace(/\//g, '-')}.pdf`;
      doc.save(fileName);

      toast({
        title: t("pg.PurchaseHistory.0813"),
        description: t("pg.PurchaseHistory.0814")
      });
    } catch (error) {
      console.error('Download error:', error);
      toast({
        title: t("pg.Settings.0001"),
        description: t("pg.PurchaseHistory.0815"),
        variant: 'destructive'
      });
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <AppHeader onMenuClick={() => setSidebarOpen(true)} />

        <main className="flex-1 overflow-y-auto overflow-x-hidden app-shell-main">
          <div className="app-gutter space-y-3.5">
            {/* Header — iOS large title */}
            <header>
              <h1 className="text-xl font-bold tracking-tight text-foreground">
                {t('purchase_history')}
              </h1>
              <p className="mt-0.5 text-sm text-foreground/60">
                {t('view_all_credit_purchases')}
              </p>
            </header>

            {/* Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              <Card className="p-2 sm:p-2.5 lg:p-3 glass">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-xs text-text-subtle font-medium">{t("pg.PurchaseHistory.0816")}</p>
                  <DollarSign className="w-3.5 sm:w-4 h-3.5 sm:h-4 text-primary flex-shrink-0" />
                </div>
                <p className="text-sm sm:text-base lg:text-lg font-semibold text-foreground truncate">TZS {formatAmount(Number(purchaseStats.total_spent))}</p>
                <p className="text-xs text-text-subtle mt-0.5 line-clamp-1">
                  {t("pg.PurchaseHistory.0817")}
                </p>
              </Card>

              <Card className="p-2 sm:p-2.5 lg:p-3 glass">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-xs text-text-subtle font-medium">{t("pg.PurchaseHistory.0818")}</p>
                  <Package className="w-3.5 sm:w-4 h-3.5 sm:h-4 text-success flex-shrink-0" />
                </div>
                <p className="text-sm sm:text-base lg:text-lg font-semibold text-foreground truncate">{Number(purchaseStats.total_credits).toLocaleString(appLocale())}</p>
                <p className="text-xs text-text-subtle mt-0.5 line-clamp-1">
                  {t("pg.PurchaseHistory.0819")}
                </p>
              </Card>

              <Card className="p-2 sm:p-2.5 lg:p-3 glass">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-xs text-text-subtle font-medium">{t("pg.PurchaseHistory.0820")}</p>
                  <TrendingUp className="w-3.5 sm:w-4 h-3.5 sm:h-4 text-warning flex-shrink-0" />
                </div>
                <p className="text-sm sm:text-base lg:text-lg font-semibold text-foreground truncate">{formatCompactNumber(Number(purchaseStats.total_purchases))}</p>
                <p className="text-xs text-text-subtle mt-0.5 line-clamp-1">
                  {t("pg.PurchaseHistory.0821")}
                </p>
              </Card>

              <Card className="p-2 sm:p-2.5 lg:p-3 glass">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-xs text-text-subtle font-medium">{t("pg.Campaigns.0717")}</p>
                  <CheckCircle2 className="w-3.5 sm:w-4 h-3.5 sm:h-4 text-green-600 flex-shrink-0" />
                </div>
                <p className="text-sm sm:text-base lg:text-lg font-semibold text-foreground truncate">{formatCompactNumber(Number(purchaseStats.completed_purchases))}</p>
                <p className="text-xs text-text-subtle mt-0.5 line-clamp-1">
                  {t("pg.PurchaseHistory.0822")}
                </p>
              </Card>

              <Card className="p-2 sm:p-2.5 lg:p-3 glass hidden md:block">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <p className="text-xs text-text-subtle font-medium">{t("pg.PurchaseHistory.0823")}</p>
                  <CheckCircle2 className="w-3.5 sm:w-4 h-3.5 sm:h-4 text-success flex-shrink-0" />
                </div>
                <p className="text-sm sm:text-base lg:text-lg font-semibold text-foreground truncate">
                  {Number(purchaseStats.success_rate).toFixed(1)}%
                </p>
                <p className="text-xs text-text-subtle mt-0.5 line-clamp-1">
                  {t("pg.PurchaseHistory.0824")}
                </p>
              </Card>
            </div>

            {/* Filters */}
            <Card className="p-2.5 sm:p-3 glass">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 sm:gap-3">
                <div className="space-y-2">
                  <Label className="text-sm">{t("pg.PurchaseHistory.0825")}</Label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-text-subtle" />
                    <Input
                      placeholder={t("pg.PurchaseHistory.0826")}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-10 text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-sm">{t("pg.Contacts.0352")}</Label>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="glass">
                      <SelectItem value="all">{t("pg.PurchaseHistory.0827")}</SelectItem>
                      <SelectItem value="completed">{t("pg.Campaigns.0717")}</SelectItem>
                      <SelectItem value="pending">{t("pg.SenderNames.0545")}</SelectItem>
                      <SelectItem value="failed">{t("pg.Campaigns.0800")}</SelectItem>
                      <SelectItem value="cancelled">{t("pg.Campaigns.0719")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-end gap-2">
                  <Button
                    variant="outline"
                    onClick={() => refresh({
                      page: currentPage,
                      page_size: pageSize,
                      status: statusFilter === "all" ? undefined : statusFilter
                    })}
                    disabled={isLoading}
                    className="flex-1 text-sm"
                  >
                    {isLoading ? (
                      <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4 mr-1" />
                    )}
                    <span>{t("pg.Settings.0134")}</span>
                  </Button>
                  <Button variant="outline" className="flex-1 text-sm" onClick={exportCsv} disabled={filteredPurchases.length === 0}>
                    <Download className="w-4 h-4 mr-1" />
                    <span>{t("pg.Contacts.0321")}</span>
                  </Button>
                </div>
              </div>
            </Card>

            {/* Transactions Table */}
            <Card className="glass">
              {/* Desktop Table View (lg and above) */}
              <div className="hidden lg:block overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border-subtle bg-muted/50">
                      <TableHead className="min-w-[140px] font-semibold">{t("pg.PurchaseHistory.0828")}</TableHead>
                      <TableHead className="min-w-[130px] font-semibold">{t("pg.PurchaseHistory.0829")}</TableHead>
                      <TableHead className="min-w-[160px] font-semibold">{t("pg.PurchaseHistory.0830")}</TableHead>
                      <TableHead className="min-w-[100px] font-semibold">{t("pg.Settings.0137")}</TableHead>
                      <TableHead className="min-w-[120px] font-semibold">{t("pg.PurchaseHistory.0831")}</TableHead>
                      <TableHead className="min-w-[100px] font-semibold">{t("pg.Contacts.0352")}</TableHead>
                      <TableHead className="text-right min-w-[80px] font-semibold">{t("pg.SenderNames.0566")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredPurchases.map((purchase) => (
                      <TableRow key={purchase.id} className="border-border-subtle hover:bg-muted/30 transition-colors">
                        <TableCell>
                          <span className="font-mono font-medium text-sm">{purchase.invoice_number}</span>
                        </TableCell>
                        <TableCell className="text-text-subtle text-sm whitespace-nowrap">
                          {formatDate(purchase.created_at)}
                        </TableCell>
                        <TableCell className="text-sm">
                          <div className="max-w-xs truncate" title={purchase.payment_method}>
                            {purchase.payment_method}
                          </div>
                        </TableCell>
                        <TableCell>
                          {purchase.credits > 0 && (
                            <Badge variant="outline" className="text-xs whitespace-nowrap">
                              {Number(purchase.credits).toLocaleString(appLocale())} SMS
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="font-semibold text-sm whitespace-nowrap">
                          TZS {Number(purchase.amount).toLocaleString(appLocale())}
                        </TableCell>
                        <TableCell>{getStatusBadge(purchase.status)}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => viewDetails(purchase)}
                              className="h-8 w-8"
                            >
                              <Eye className="w-4 h-4" />
                            </Button>
                            {purchase.status === "completed" && (
                              <Button
                                variant="ghost"
                                size="icon"
                                title={t("pg.PurchaseHistory.0832")}
                                className="h-8 w-8"
                                onClick={() => downloadReceipt(purchase)}
                              >
                                <Download className="w-4 h-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Tablet View (md to lg) */}
              <div className="hidden md:block lg:hidden overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="border-border-subtle bg-muted/50">
                      <TableHead className="min-w-[120px] font-semibold text-xs">{t("pg.PurchaseHistory.0833")}</TableHead>
                      <TableHead className="min-w-[100px] font-semibold text-xs">{t("pg.PurchaseHistory.0829")}</TableHead>
                      <TableHead className="min-w-[110px] font-semibold text-xs">{t("pg.PurchaseHistory.0834")}</TableHead>
                      <TableHead className="min-w-[80px] font-semibold text-xs">{t("pg.PurchaseHistory.0831")}</TableHead>
                      <TableHead className="min-w-[80px] font-semibold text-xs">{t("pg.Contacts.0352")}</TableHead>
                      <TableHead className="text-right min-w-[70px] font-semibold text-xs">{t("pg.PurchaseHistory.0835")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredPurchases.map((purchase) => (
                      <TableRow key={purchase.id} className="border-border-subtle hover:bg-muted/30 transition-colors">
                        <TableCell>
                          <span className="font-mono font-medium text-xs">{purchase.invoice_number}</span>
                        </TableCell>
                        <TableCell className="text-text-subtle text-xs whitespace-nowrap">
                          {formatDate(purchase.created_at).split(',')[0]}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="max-w-xs truncate" title={purchase.payment_method}>
                            {purchase.payment_method}
                          </div>
                        </TableCell>
                        <TableCell className="font-semibold text-xs whitespace-nowrap">
                          TZS {(Number(purchase.amount) / 1000).toFixed(0)}K
                        </TableCell>
                        <TableCell className="text-xs">{getStatusBadge(purchase.status)}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => viewDetails(purchase)}
                            className="h-7 w-7"
                          >
                            <Eye className="w-3 h-3" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile View (below md) */}

              {/* Mobile Card View */}
              <div className="md:hidden grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 sm:p-3">
                {filteredPurchases.map((purchase) => (
                  <Card key={purchase.id} className="p-3 sm:p-4 glass-subtle hover:shadow-md transition-all">
                    <div className="space-y-3">
                      {/* Header Row */}
                      <div className="flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="font-mono font-medium text-xs sm:text-sm mb-1 truncate" title={purchase.invoice_number}>
                              {purchase.invoice_number}
                            </div>
                            <div className="text-xs text-text-subtle line-clamp-1">
                              {formatDate(purchase.created_at).split(',')[0]}
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => viewDetails(purchase)}
                            className="h-7 w-7 flex-shrink-0"
                          >
                            <Eye className="w-4 h-4" />
                          </Button>
                        </div>
                        <div>{getStatusBadge(purchase.status)}</div>
                      </div>

                      {/* Payment Method */}
                      <div className="space-y-1">
                        <div className="text-xs text-text-subtle font-medium">{t("pg.PurchaseHistory.0834")}</div>
                        <div className="text-xs sm:text-sm text-foreground line-clamp-2">
                          {purchase.payment_method}
                        </div>
                      </div>

                      {/* Credits and Amount Row */}
                      <div className="space-y-2 pt-2 border-t border-border-subtle">
                        {purchase.credits > 0 && (
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-text-subtle">{t("pg.Settings.0137")}</span>
                            <Badge variant="outline" className="text-xs whitespace-nowrap">
                              {Number(purchase.credits).toLocaleString(appLocale())} SMS
                            </Badge>
                          </div>
                        )}
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-text-subtle font-medium">{t("pg.SenderNames.0544")}</span>
                          <div className="font-semibold text-sm sm:text-base text-right text-primary">
                            TZS {Number(purchase.amount).toLocaleString(appLocale())}
                          </div>
                        </div>
                      </div>

                      {/* Download Receipt Button for Completed */}
                      {purchase.status === "completed" && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full text-xs"
                          onClick={() => downloadReceipt(purchase)}
                        >
                          <Download className="w-3 h-3 mr-1" />
                          <span className="hidden xs:inline">{t("pg.PurchaseHistory.0832")}</span>
                          <span className="inline xs:hidden">{t("pg.PurchaseHistory.0836")}</span>
                        </Button>
                      )}
                    </div>
                  </Card>
                ))}
              </div>

              {filteredPurchases.length === 0 && !isLoading && (
                <div className="p-8 md:p-12 text-center">
                  <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-primary/10 flex items-center justify-center">
                    <FileText className="w-8 h-8 text-primary" />
                  </div>
                  <h3 className="font-heading text-lg font-semibold mb-2">
                    {t('no_transactions')}
                  </h3>
                  <p className="text-text-subtle text-sm">
                    {t("pg.PurchaseHistory.0837")}
                  </p>
                </div>
              )}

              {isLoading && (
                <div className="p-8 md:p-12 text-center">
                  <Loader2 className="w-8 h-8 mx-auto mb-4 animate-spin text-primary" />
                  <p className="text-text-subtle text-sm">{t("pg.PurchaseHistory.0838")}</p>
                </div>
              )}

              {/* Pagination Controls */}
              {pagination && filteredPurchases.length > 0 && (
                <div className="p-3 border-t border-border-subtle flex items-center justify-between flex-wrap gap-3">
                  <div className="text-xs sm:text-sm text-text-subtle">
                    {t("pg.Contacts.0354")} {((currentPage - 1) * pageSize) + 1} {t("pg.Contacts.0355")} {Math.min(currentPage * pageSize, pagination.total_count)} {t("pg.Contacts.0356")} {pagination.total_count} {t("pg.PurchaseHistory.0821")}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => goToPage(currentPage - 1, {
                        page_size: pageSize,
                        status: statusFilter === "all" ? undefined : statusFilter
                      })}
                      disabled={!pagination.has_previous || isLoading}
                      className="h-8"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </Button>

                    <div className="flex items-center gap-1">
                      <span className="text-xs sm:text-sm text-text-subtle">{t("pg.Contacts.0359")}</span>
                      <Input
                        type="number"
                        value={currentPage}
                        onChange={(e) => {
                          const page = parseInt(e.target.value) || 1;
                          if (page > 0 && page <= pagination.total_pages) {
                            setCurrentPage(page);
                          }
                        }}
                        className="w-12 h-8 text-xs text-center"
                        min="1"
                        max={pagination.total_pages}
                      />
                      <span className="text-xs sm:text-sm text-text-subtle">{t("pg.Contacts.0356")} {pagination.total_pages}</span>
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => goToPage(currentPage + 1, {
                        page_size: pageSize,
                        status: statusFilter === "all" ? undefined : statusFilter
                      })}
                      disabled={!pagination.has_next || isLoading}
                      className="h-8"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>

                  <Select value={pageSize.toString()} onValueChange={(value) => {
                    setPageSize(parseInt(value));
                    setCurrentPage(1);
                  }}>
                    <SelectTrigger className="w-24 h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="glass">
                      <SelectItem value="10" className="text-xs">{t("pg.PurchaseHistory.0839")}</SelectItem>
                      <SelectItem value="20" className="text-xs">{t("pg.PurchaseHistory.0840")}</SelectItem>
                      <SelectItem value="50" className="text-xs">{t("pg.PurchaseHistory.0841")}</SelectItem>
                      <SelectItem value="100" className="text-xs">{t("pg.PurchaseHistory.0842")}</SelectItem>
                      <SelectItem value="200" className="text-xs">200</SelectItem>
                      <SelectItem value="500" className="text-xs">500</SelectItem>
                      <SelectItem value="1000" className="text-xs">1000</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </Card>

            {/* Purchase Details Sheet */}
            <Sheet open={showDetails} onOpenChange={setShowDetails}>
              <SheetContent className="glass w-full sm:max-w-lg">
                <SheetHeader>
                  <SheetTitle className="text-sm sm:text-base">{t("pg.PurchaseHistory.0843")}</SheetTitle>
                  <SheetDescription className="text-xs sm:text-sm">
                    {t("pg.PurchaseHistory.0844")}
                  </SheetDescription>
                </SheetHeader>

                {selectedTransaction && (
                  <div className="mt-4 sm:mt-6 space-y-4 sm:space-y-6">
                    {/* Invoice Info */}
                    <div className="space-y-3">
                      <h3 className="font-semibold text-sm sm:text-base">{t("pg.PurchaseHistory.0845")}</h3>
                      <div className="space-y-2 text-xs sm:text-sm">
                        <div className="flex justify-between">
                          <span className="text-text-subtle">{t("pg.PurchaseHistory.0828")}</span>
                          <span className="font-mono font-medium">{selectedTransaction.invoice_number}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-text-subtle">{t("pg.PurchaseHistory.0846")}</span>
                          <span className="font-medium">{selectedTransaction.package_name}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-text-subtle">{t("pg.PurchaseHistory.0829")}</span>
                          <span>{formatDate(selectedTransaction.created_at)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-text-subtle">{t("pg.Contacts.0352")}</span>
                          {getStatusBadge(selectedTransaction.status)}
                        </div>
                        {selectedTransaction.completed_at && (
                          <div className="flex justify-between">
                            <span className="text-text-subtle">{t("pg.Campaigns.0717")}</span>
                            <span>{formatDate(selectedTransaction.completed_at)}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Credits Info */}
                    {selectedTransaction.credits > 0 && (
                      <div className="space-y-3">
                        <h3 className="font-semibold text-sm sm:text-base">{t("pg.PurchaseHistory.0847")}</h3>
                        <div className="space-y-2 text-xs sm:text-sm">
                          <div className="flex justify-between">
                            <span className="text-text-subtle">{t("pg.Settings.0135")}</span>
                            <span className="font-medium">{selectedTransaction.credits.toLocaleString(appLocale())}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-text-subtle">{t("pg.PurchaseHistory.0848")}</span>
                            <span>TZS {Number(selectedTransaction.unit_price || 0).toLocaleString(appLocale())}/SMS</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Payment Info */}
                    <div className="space-y-3">
                      <h3 className="font-semibold text-sm sm:text-base">{t("pg.PurchaseHistory.0849")}</h3>
                      <div className="space-y-2 text-xs sm:text-sm">
                        <div className="flex justify-between">
                          <span className="text-text-subtle">{t("pg.PurchaseHistory.0850")}</span>
                          <span className="font-medium">{selectedTransaction.payment_method_display || selectedTransaction.payment_method}</span>
                        </div>
                        <div className="flex justify-between items-center pt-2 border-t border-border-subtle">
                          <span className="font-semibold text-sm sm:text-base">{t("pg.PurchaseHistory.0851")}</span>
                          <span className="text-base sm:text-lg font-bold text-primary">
                            TZS {Number(selectedTransaction.amount).toLocaleString(appLocale())}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="space-y-2">
                      {selectedTransaction.status === "completed" && (
                        <Button
                          variant="outline"
                          className="w-full text-sm"
                          onClick={() => downloadReceipt(selectedTransaction)}
                        >
                          <Download className="w-4 h-4 mr-2" />
                          {t("pg.PurchaseHistory.0832")}
                        </Button>
                      )}
                      {selectedTransaction.status === "pending" && (
                        <Button variant="outline" className="w-full text-sm">
                          {t("pg.PurchaseHistory.0852")}
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </SheetContent>
            </Sheet>
          </div>
        </main>
      </div>
    </div>
  );
};

export default PurchaseHistory;
