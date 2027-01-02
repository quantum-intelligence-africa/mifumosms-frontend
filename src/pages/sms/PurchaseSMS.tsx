import { useMemo, useState, useEffect, useCallback, useRef } from "react";
import { logger } from "@/utils/logger";
import {
  CreditCard,
  Wallet,
  Check,
  RefreshCw,
  Loader2,
  AlertCircle,
  CheckCircle,
  Clock,
  Smartphone,
  Calculator,
  MessageSquare,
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiClient, SMSPackage, SMSBalance, WhatsAppCreditBalance, PaymentInitiationRequest, PaymentProgress, CustomSMSCalculation } from "@/lib/api";
import { useLanguage } from "@/hooks/useLanguage";
import { detectMobileMoneyProvider, validateMobileMoneyNumber } from "@/utils/phoneUtils";

import { appLocale } from "@/utils/appLocale";
import { loadPriceSteps, money, priceText, rangeText, stepFor, whatsAppCard, type PriceStep } from "@/utils/smsPrices";
const MOBILE_MONEY_PROVIDER_NAMES: Record<string, string> = {
  vodacom: "Vodacom M-Pesa",
  tigo: "Tigo Pesa",
  airtel: "Airtel Money",
  halotel: "Halotel Money",
};

interface PaymentState {
  transactionId?: string;
  orderId?: string;
  status?: string;
  progress?: PaymentProgress;
  isActive: boolean;
}

interface CustomSMSState {
  credits: number;
  unitPrice: number;
  totalPrice: number;
  activeTier: string;
  savingsPercentage: number;
}

const PurchaseSMS = () => {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const { toast } = useToast();
  const { t } = useLanguage();
  const isMobile = useIsMobile();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [serviceType, setServiceType] = useState<"sms" | "whatsapp">("sms");
  const [selectedPackage, setSelectedPackage] = useState<string>("");
  const [selectedPackageId, setSelectedPackageId] = useState<string>("");
  const [customCredits, setCustomCredits] = useState("");
  const [userPaymentNumber, setUserPaymentNumber] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [userName, setUserName] = useState("");
  const [showInvoice, setShowInvoice] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [packagesLoading, setPackagesLoading] = useState(true);
  const [balanceLoading, setBalanceLoading] = useState(true);
  const [packages, setPackages] = useState<SMSPackage[]>([]);
  const [steps, setSteps] = useState<Record<"sms" | "whatsapp", PriceStep[]>>({ sms: [], whatsapp: [] });
  const [pricesFailed, setPricesFailed] = useState({ sms: false, whatsapp: false });
  const [balance, setBalance] = useState<SMSBalance | WhatsAppCreditBalance | null>(null);
  const [paymentState, setPaymentState] = useState<PaymentState>({ isActive: false });
  // In a ref, not in state: the check that runs every 5 seconds must be able to stop itself.
  const polling = useRef<{ timer?: ReturnType<typeof setInterval>; limit?: ReturnType<typeof setTimeout> }>({});
  const stopPolling = useCallback(() => {
    clearInterval(polling.current.timer);
    clearTimeout(polling.current.limit);
    polling.current = {};
  }, []);
  const [customSMSState, setCustomSMSState] = useState<CustomSMSState | null>(null);
  const [isCalculatingCustom, setIsCalculatingCustom] = useState(false);
  const [customCreditsError, setCustomCreditsError] = useState<string>("");

  const fetchBalance = useCallback(async (type: "sms" | "whatsapp") => {
    try {
      setBalanceLoading(true);
      setBalance(null);

      const balanceResponse =
        type === "whatsapp"
          ? await apiClient.getWhatsAppCreditBalance()
          : await apiClient.getSMSBalance();

      if (balanceResponse.success && balanceResponse.data) {
        setBalance(balanceResponse.data);
      }
    } catch (error) {
      logger.warn("Error fetching balance");
    } finally {
      setBalanceLoading(false);
    }
  }, []);

  // The packages on sale and the price steps, both as staff set them in the admin portal.
  const fetchPrices = useCallback(async () => {
    setPackagesLoading(true);
    const [smsResp, smsSteps, waSteps] = await Promise.all([
      apiClient.getSMSPackages().catch(() => null),
      loadPriceSteps("sms").catch(() => null),
      loadPriceSteps("whatsapp").catch(() => null),
    ]);
    const data = smsResp?.success ? (smsResp.data as SMSPackage[] | { results?: SMSPackage[] } | undefined) : undefined;
    setPackages(Array.isArray(data) ? data : data?.results ?? []);
    setSteps({ sms: smsSteps ?? [], whatsapp: waSteps ?? [] });
    setPricesFailed({ sms: !smsResp?.success, whatsapp: !waSteps });
    setPackagesLoading(false);
  }, []);
  useEffect(() => { void fetchPrices(); }, [fetchPrices]);

  // Fetch balance on mount and whenever the service type changes
  useEffect(() => {
    fetchBalance(serviceType);
  }, [fetchBalance, serviceType]);

  // Cleanup payment polling on unmount
  useEffect(() => stopPolling, [stopPolling]);

  // Mobile money provider is detected from the number itself — the user never picks a network
  const detectedProvider = useMemo(() => detectMobileMoneyProvider(userPaymentNumber), [userPaymentNumber]);

  // Payment details for each method
  const paymentDetails = {
    mpesa: {
      number: "0762 123 456",
      instructions: "Send money to this M-Pesa number and include your account reference"
    },
    tigopesa: {
      number: "0652 123 456",
      instructions: "Send money to this Tigo Pesa number and include your account reference"
    },
    airtel: {
      number: "0682 123 456",
      instructions: "Send money to this Airtel Money number and include your account reference"
    },
    card: {
      number: "Account: 1234567890",
      instructions: "Use this account number for card payments"
    },
    bank: {
      number: "Account: 9876543210",
      instructions: "Transfer to this bank account number"
    }
  };

  const shownPackages = useMemo(
    () => (serviceType === "whatsapp" ? steps.whatsapp.map(whatsAppCard) : packages),
    [serviceType, steps.whatsapp, packages],
  );
  const selectedPkg = shownPackages.find((p) => p.id === selectedPackage);

  const typedCredits = Math.max(parseInt(customCredits || "0", 10) || 0, 0);
  const parsedCredits = selectedPackage ? selectedPkg?.credits || 0 : typedCredits;
  const activeTier = stepFor(steps[serviceType], parsedCredits);
  // The server's own total. Nothing is shown, and nothing can be paid, until it has answered for exactly this amount.
  const total = selectedPackage
    ? (selectedPkg ? Number(selectedPkg.price) : null)
    : customSMSState && customSMSState.credits === typedCredits ? customSMSState.totalPrice : null;

  // The server prices the amount as it is typed (the same address serves SMS and WhatsApp through purchase_type).
  useEffect(() => {
    setCustomSMSState(null);
    setIsCalculatingCustom(false);
    if (!typedCredits || selectedPackage) { setCustomCreditsError(""); return; }
    if (typedCredits < (serviceType === "whatsapp" ? 10000 : 1000)) {
      setCustomCreditsError(serviceType === "whatsapp" ? t("pg.PurchaseSMS.0886") : t("min_purchase_required"));
      return;
    }
    setCustomCreditsError("");
    setIsCalculatingCustom(true);
    let cancelled = false;
    const timer = setTimeout(async () => {
      const response = await apiClient.calculateCustomSMSPrice({ credits: typedCredits, purchase_type: serviceType }).catch(() => null);
      if (cancelled) return;
      setIsCalculatingCustom(false);
      if (response?.success && Number(response.data?.total_price) > 0) {
        setCustomSMSState({
          credits: response.data.credits,
          unitPrice: response.data.unit_price,
          totalPrice: response.data.total_price,
          activeTier: response.data.active_tier,
          savingsPercentage: response.data.savings_percentage,
        });
      } else {
        setCustomCreditsError(priceText().failed);
      }
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [typedCredits, selectedPackage, serviceType, t]);

  // Reset selection when switching service type
  useEffect(() => {
    setSelectedPackage("");
    setSelectedPackageId("");
    setCustomCredits("");
    setCustomSMSState(null);
  }, [serviceType]);

  // Payment polling function
  const pollPaymentStatus = async (transactionId: string) => {
    try {
      const response = await apiClient.checkPaymentStatus(transactionId);
      if (response.success && response.data) {
        setPaymentState({
          transactionId: response.data.transaction_id,
          orderId: response.data.order_id,
          status: response.data.status,
          progress: response.data.progress,
          isActive: true
        });

        if (response.data.status === 'completed') {
          // Payment completed successfully
          stopPolling();
          setPaymentState(prev => ({ ...prev, isActive: false }));
          setShowInvoice(false);
          setProcessing(false);

          // Refresh balance
          await fetchBalance(serviceType);

          toast({
            title: t("pg.PurchaseSMS.0853"),
            description: `${serviceType === "whatsapp" ? "WhatsApp" : "SMS"} credits have been added to your account`,
          });

          // Reset form
          setSelectedPackage("");
          setSelectedPackageId("");
          setCustomCredits("");
          setUserPaymentNumber("");
          setUserEmail("");
          setUserName("");
        } else if (response.data.status === 'failed' || response.data.status === 'expired' || response.data.status === 'cancelled') {
          // Payment failed or expired
          stopPolling();
          setPaymentState(prev => ({ ...prev, isActive: false }));
          setShowInvoice(false);
          setProcessing(false);

          toast({
            title: t("pg.PurchaseSMS.0854"),
            description: t("pg.PurchaseSMS.0855"),
            variant: "destructive"
          });
        }
      }
    } catch (error) {
      logger.warn('Error polling payment status');
    }
  };

  const handlePurchase = async () => {
    if (!selectedPackage && !customCredits) {
      toast({
        title: t("pg.PurchaseSMS.0856"),
        description: t("pg.PurchaseSMS.0857"),
        variant: "destructive"
      });
      return;
    }

    // Validate custom credits if custom amount is selected
    if (customCredits && customCreditsError) {
      toast({
        title: t("pg.PurchaseSMS.0858"),
        description: customCreditsError,
        variant: "destructive"
      });
      return;
    }

    if (!userPaymentNumber.trim() || !validateMobileMoneyNumber(userPaymentNumber)) {
      toast({
        title: t("pg.PurchaseSMS.0859"),
        description: t("pg.PurchaseSMS.0860"),
        variant: "destructive"
      });
      return;
    }

    if (!userEmail.trim()) {
      toast({
        title: t("pg.PurchaseSMS.0861"),
        description: t("pg.PurchaseSMS.0862"),
        variant: "destructive"
      });
      return;
    }

    if (!userName.trim()) {
      toast({
        title: t("pg.PurchaseSMS.0863"),
        description: t("pg.PurchaseSMS.0864"),
        variant: "destructive"
      });
      return;
    }

    if (total === null) {
      toast({ title: priceText().failed, variant: "destructive" });
      return;
    }

    // Reset any lingering payment state from a previous purchase so the dialog
    // always opens on the "Confirm purchase" view, never on a stale progress screen.
    setPaymentState({ isActive: false });
    setProcessing(false);
    setShowInvoice(true);
  };

  const confirmPurchase = async () => {
    setProcessing(true);

    try {
      let response;
      // Fall back to vodacom if the number's prefix isn't in our known list —
      // the backend still needs a provider value, and this covers rare prefixes.
      const provider = detectedProvider || 'vodacom';

      if (selectedPackage) {
        // Package purchase
        const packageId = selectedPackageId || selectedPackage;
        // WhatsApp has price steps, not packages: it is bought by number of messages.
        if (serviceType === "whatsapp") {
          const credits = selectedPkg?.credits ?? 0;
          response = await apiClient.initiateCustomSMSPayment({
            credits,
            purchase_type: "whatsapp",
            buyer_email: userEmail,
            buyer_name: userName,
            buyer_phone: userPaymentNumber,
            mobile_money_provider: provider,
          });
        } else {
          logger.debug('Processing package purchase', { packageId, serviceType });
          const paymentData = {
            package_id: packageId,
            // Always tag the channel so the backend wallet routing is unambiguous.
            purchase_type: serviceType,
            buyer_email: userEmail,
            buyer_name: userName,
            buyer_phone: userPaymentNumber,
            mobile_money_provider: provider,
          };
          response = await apiClient.initiatePayment(paymentData);
        }
      } else if (customCredits) {
        // Custom purchase — purchase_type differentiates SMS vs WhatsApp on the backend
        response = await apiClient.initiateCustomSMSPayment({
          credits: parseInt(customCredits),
          purchase_type: serviceType,
          buyer_email: userEmail,
          buyer_name: userName,
          buyer_phone: userPaymentNumber,
          mobile_money_provider: provider
        });
      } else {
        toast({
          title: t("pg.PurchaseSMS.0865"),
          description: t("pg.PurchaseSMS.0857"),
          variant: "destructive"
        });
        setProcessing(false);
        return;
      }

      if (response.success && response.data) {
        const { transaction_id, order_id } = response.data;

        setPaymentState({
          transactionId: transaction_id,
          orderId: order_id,
          status: 'pending',
          progress: response.data.progress,
          isActive: true
        });

        // Start polling for payment status only if transaction_id exists
        if (transaction_id) {
          stopPolling();
          polling.current.timer = setInterval(() => { void pollPaymentStatus(transaction_id); }, 5000);
          // Stop asking after 30 minutes without an answer from the phone.
          polling.current.limit = setTimeout(() => {
            stopPolling();
            setPaymentState((prev) => ({ ...prev, isActive: false }));
            setProcessing(false);
            setShowInvoice(false);
            toast({ title: t("pg.PurchaseSMS.0869"), description: t("pg.PurchaseSMS.0870"), variant: "destructive" });
          }, 30 * 60 * 1000);
        } else {
          // If no transaction_id, just mark as processing without polling
          toast({
            title: t("pg.PurchaseSMS.0866"),
            description: t("pg.PurchaseSMS.0867"),
          });
        }

        toast({
          title: t("pg.PurchaseSMS.0868"),
          description: t("pg.PurchaseSMS.0867"),
        });
      } else {
        setProcessing(false);
        logger.error('Payment initiation failed', { status: response.status });

        // Check for specific package ID format error
        if (response.error && response.error.includes('Invalid package ID format')) {
          toast({
            title: t("pg.PurchaseSMS.0871"),
            description: t("pg.PurchaseSMS.0872"),
            variant: "destructive"
          });
        } else {
        toast({
          title: t("pg.PurchaseSMS.0854"),
          description: response.error || "Failed to initiate payment",
          variant: "destructive"
        });
        }
      }
    } catch (error) {
      setProcessing(false);
      logger.error('Payment error occurred');
      toast({
        title: t("pg.PurchaseSMS.0873"),
        description: error instanceof Error ? error.message : "An unexpected error occurred. Please try again.",
        variant: "destructive"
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
                {serviceType === "whatsapp" ? t("pg.PurchaseSMS.0874") : t('purchase_sms_credits')}
              </h1>
              <p className="mt-0.5 text-sm text-foreground/60">
                {t('top_up_account')}
              </p>
            </header>

            {/* Service Type Toggle */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-muted w-fit">
              <button
                onClick={() => setServiceType("sms")}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                  serviceType === "sms"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-text-subtle hover:text-foreground"
                }`}
              >
                <Smartphone className="w-4 h-4" />
                SMS
              </button>
              <button
                onClick={() => setServiceType("whatsapp")}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                  serviceType === "whatsapp"
                    ? "bg-background text-foreground shadow-sm"
                    : "text-text-subtle hover:text-foreground"
                }`}
              >
                <MessageSquare className="w-4 h-4" />
                WhatsApp
              </button>
            </div>

            {/* Balance Card */}
            <Card className="p-3 sm:p-4 glass">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-text-subtle mb-1">{t('current_balance')}</p>
                  {balanceLoading ? (
                    <div className="space-y-2">
                      <Skeleton className="h-8 w-32" />
                    </div>
                  ) : (
                  <p className="text-2xl sm:text-3xl font-bold text-foreground">
                    {balance?.credits?.toLocaleString(appLocale()) || 0}{" "}
                    <span className="text-base sm:text-lg font-normal text-text-subtle">
                      {serviceType === "whatsapp" ? t("pg.PurchaseSMS.0875") : "SMS"}
                    </span>
                  </p>
                  )}
                </div>
                <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-full gradient-primary flex items-center justify-center">
                  <Wallet className="w-6 h-6 sm:w-8 sm:h-8 text-primary-foreground" />
                </div>
              </div>
            </Card>

            {/* Custom Amount */}
            <Card className="p-3 sm:p-4 glass">
              <h3 className="font-heading text-base sm:text-lg font-semibold mb-3 flex items-center gap-2">
                <Calculator className="w-4 h-4" />
                {t('enter_custom_amount')}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-sm">
                    {serviceType === "whatsapp" ? t("pg.PurchaseSMS.0876") : t("pg.PurchaseSMS.0877")}
                  </Label>
                  <Input
                    type="number"
                    placeholder="e.g., 5000"
                    value={customCredits !== "" ? customCredits : (selectedPackage ? String(selectedPkg?.credits || "") : "")}
                    onChange={(e) => {
                      const value = e.target.value;
                      setCustomCredits(value);
                      if (selectedPackage) {
                        setSelectedPackage("");
                        setSelectedPackageId("");
                      }
                    }}
                    onFocus={() => {
                      if (selectedPackage && customCredits === "") {
                        setCustomCredits(String(selectedPkg?.credits || ""));
                        setSelectedPackage("");
                        setSelectedPackageId("");
                      }
                    }}
                    className={`h-9 text-sm ${
                      customCreditsError ? "border-red-500 focus:border-red-500 focus:ring-red-500" : ""
                    }`}
                    min={serviceType === "whatsapp" ? "10000" : "1000"}
                  />
                  {selectedPackage && customCredits === "" ? (
                    <p className="text-xs text-text-subtle">{t('base_credits_from_package')}</p>
                  ) : customCreditsError ? (
                    <p className="text-xs text-red-500 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />
                      {customCreditsError}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-1">
                  <Label className="text-sm">{t('total_cost')}</Label>
                  <div className="h-9 px-3 rounded-lg glass-subtle flex items-center text-base font-semibold">
                    {isCalculatingCustom ? (
                      <div className="flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {t('calculating')}
                      </div>
                    ) : (
                      total === null ? "—" : `TZS ${money(total)}`
                    )}
                  </div>
                </div>
              </div>

              {/* Pricing tier breakdown */}
              {parsedCredits > 0 && !selectedPackage && (
                <div className="mt-3 p-3 bg-primary/5 rounded-lg border border-primary/20">
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-medium">{t("pg.PurchaseSMS.0878")}</span>
                      <Badge variant="secondary">
                        {activeTier?.name ?? "—"}
                      </Badge>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-text-subtle">{t("pg.PurchaseSMS.0879")}</span>
                      <span className="text-sm font-medium">
                        TZS {activeTier ? money(activeTier.rate) : "—"}/{serviceType === "whatsapp" ? t("pg.PurchaseSMS.0880") : "SMS"}
                      </span>
                    </div>
                    {serviceType === "sms" && customSMSState?.savingsPercentage > 0 && (
                      <div className="flex justify-between items-center">
                        <span className="text-sm text-text-subtle">{t("pg.PurchaseSMS.0881")}</span>
                        <span className="text-sm font-medium text-success">
                          {customSMSState.savingsPercentage}{t("pg.PurchaseSMS.0882")}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {serviceType === "sms" && (
                <div className="mt-2 text-xs text-text-subtle flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                  <span>
                    {customSMSState ? (
                      <>{t("pg.PurchaseSMS.0883")}</>
                    ) : (
                      <>{t("pg.PurchaseSMS.0884")} {activeTier ? (
                        <><b>{activeTier.name}</b>, {rangeText(activeTier, "sms")}, TZS {money(activeTier.rate)}/SMS</>
                      ) : "—"}</>
                    )}
                  </span>
                  <span>{t('min_purchase_required')}</span>
                </div>
              )}
              {serviceType === "whatsapp" && (
                <p className="mt-2 text-xs text-text-subtle text-right">
                  {t("pg.PurchaseSMS.0886")}
                </p>
              )}
            </Card>

            {/* Payment Details - shown once the user has picked an amount */}
            {(selectedPackage || customCredits) && (
            <Card className="p-3 sm:p-4 glass">
              <h3 className="font-heading text-base sm:text-lg font-semibold mb-3">{t('select_payment_method')}</h3>

              {/* Payment Number Input — the network (Vodacom/Tigo/Airtel/Halotel) is
                  detected automatically from the number, so there's nothing to pick. */}
              <div className="space-y-1">
                <Label htmlFor="paymentNumber" className="text-sm">
                  {t("pg.PurchaseSMS.0887")}
                </Label>
                <div className="relative">
                  <Smartphone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-text-subtle" />
                  <Input
                    id="paymentNumber"
                    type="tel"
                    placeholder="e.g., 0762 123 456"
                    value={userPaymentNumber}
                    onChange={(e) => setUserPaymentNumber(e.target.value)}
                    className="h-10 text-sm pl-9"
                  />
                  {detectedProvider && (
                    <Badge variant="secondary" className="absolute right-2 top-1/2 -translate-y-1/2 text-xs">
                      {MOBILE_MONEY_PROVIDER_NAMES[detectedProvider]}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-text-subtle">
                  {t('enter_phone_number_mobile_money')}
                </p>
              </div>

              {/* Email Field */}
              <div className="mt-3 space-y-1">
                <Label htmlFor="userEmail" className="text-sm font-medium text-foreground">
                  {t('email_address')}
                </Label>
                <Input
                  id="userEmail"
                  type="email"
                  placeholder={t("pg.PurchaseSMS.0888")}
                  value={userEmail}
                  onChange={(e) => setUserEmail(e.target.value)}
                  className="h-9 text-sm"
                />
                <p className="text-xs text-text-subtle">
                  {t('receipt_and_confirmation')}
                </p>
              </div>

              {/* Name Field */}
              <div className="mt-3 space-y-1">
                <Label htmlFor="userName" className="text-sm font-medium text-foreground">
                  {t('full_name')}
                </Label>
                <Input
                  id="userName"
                  type="text"
                  placeholder={t("pg.PurchaseSMS.0889")}
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  className="h-9 text-sm"
                />
                <p className="text-xs text-text-subtle">
                  {t('full_name_account')}
                </p>
              </div>
            </Card>
            )}

            {/* Proceed Button */}
            {(selectedPackage || customCredits) && (
              <div className="flex justify-end">
                <Button
                  size="lg"
                  onClick={handlePurchase}
                  className="w-full sm:w-auto"
                  disabled={customCreditsError !== "" || total === null}
                >
                  {t('proceed_to_payment')}
                </Button>
              </div>
            )}

            {/* Package Selection — shown last, as an optional preset alternative to the custom amount above */}
            <div>
              <h2 className="font-heading text-base sm:text-lg font-semibold mb-2">{t('choose_package')}</h2>
              <div>
                {!packagesLoading && shownPackages.length === 0 && (
                  <Card className="p-4 glass flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-foreground">{pricesFailed[serviceType] ? priceText().failed : priceText().none}</p>
                    <Button variant="outline" size="sm" onClick={() => void fetchPrices()}>{t("common.try_again")}</Button>
                  </Card>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 w-full">
                {packagesLoading ? (
                  Array.from({ length: 3 }).map((_, index) => (
                    <Card key={index} className="p-3 sm:p-4 glass h-full">
                      <Skeleton className="h-5 w-16 mb-2" />
                      <Skeleton className="h-7 w-24 mb-3" />
                      <div className="space-y-2 mb-3 flex-1">
                        <Skeleton className="h-4 w-full" />
                        <Skeleton className="h-4 w-3/4" />
                        <Skeleton className="h-4 w-1/2" />
                      </div>
                      <Skeleton className="h-5 w-full" />
                    </Card>
                  ))
                ) : (
                  shownPackages.map((pkg) => {
                    const isWhatsApp = serviceType === "whatsapp";
                    const step = stepFor(steps[serviceType], pkg.credits);
                    return (
                    <Card
                      key={pkg.id}
                      className={`p-3 sm:p-4 cursor-pointer transition-smooth glass relative overflow-visible h-full flex flex-col ${
                        selectedPackage === pkg.id
                          ? isWhatsApp
                            ? "ring-2 ring-emerald-500 shadow-lg shadow-emerald-500/20"
                            : "ring-2 ring-primary shadow-lg"
                          : "hover:shadow-lg"
                      }`}
                      onClick={() => {
                        setSelectedPackage(pkg.id);
                        setSelectedPackageId(pkg.id);
                        setCustomCredits("");
                      }}
                    >
                      {pkg.is_popular && (
                        <div className="absolute -top-3 left-0 right-0 flex justify-center z-10">
                          <Badge className={`${isWhatsApp ? "bg-emerald-500 text-white" : "bg-primary text-primary-foreground"} text-xs px-3 py-1 font-semibold whitespace-nowrap`}>
                            {t("pg.PurchaseSMS.0890")}
                          </Badge>
                        </div>
                      )}
                      {/* Channel pill — makes it obvious which service this card is for */}
                      <div className="flex items-center gap-1.5 mb-2">
                        <span className={`text-[9.5px] font-bold tracking-wider uppercase px-1.5 py-0.5 rounded-full ${
                          isWhatsApp
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : "bg-primary/10 text-primary"
                        }`}>
                          {isWhatsApp ? "WhatsApp" : "SMS"}
                        </span>
                      </div>
                      <h3 className="font-heading text-base sm:text-lg font-bold mb-2 text-foreground">{pkg.name}</h3>
                      <div className="mb-3">
                        <p className={`text-xl sm:text-2xl font-bold mb-1 ${isWhatsApp ? "text-emerald-700 dark:text-emerald-400" : "text-foreground"}`}>
                          TZS {money(pkg.unit_price)}/{isWhatsApp ? t("pg.PurchaseSMS.0880") : "SMS"}
                        </p>
                        <p className="text-xs text-text-subtle">
                          {step ? rangeText(step, serviceType) : null}
                        </p>
                        <p className="mt-1 text-sm font-semibold text-foreground">{pkg.credits.toLocaleString(appLocale())} {priceText()[serviceType]} · TZS {money(pkg.price)}</p>
                      </div>
                      <div className="space-y-2 mb-3 flex-1">
                        {pkg.features?.map((feature, i) => (
                          <div key={i} className="flex items-start text-xs text-foreground">
                            <Check className={`w-3 h-3 ${isWhatsApp ? "text-emerald-500" : "text-green-500"} mr-2 flex-shrink-0 mt-0.5`} />
                            <span>{feature}</span>
                          </div>
                        ))}
                      </div>
                      {selectedPackage === pkg.id && (
                        <Badge variant="secondary" className={`w-full justify-center text-[10px] mt-auto ${isWhatsApp ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : ""}`}>
                          {t("pg.PurchaseSMS.0894")}
                        </Badge>
                      )}
                    </Card>
                  );
                  })
                )}
              </div>
              </div>
            </div>

            {/* Invoice Dialog */}
            <Dialog
              open={showInvoice}
              onOpenChange={(open) => {
                setShowInvoice(open);
                // When the dialog closes, clear any in-progress payment UI so a
                // subsequent "Proceed to payment" click opens on the fresh review screen.
                if (!open) {
                  setPaymentState({ isActive: false });
                  setProcessing(false);
                }
              }}
            >
              <DialogContent className="glass max-w-[95vw] sm:max-w-md max-h-[90vh] overflow-y-auto">
                <DialogHeader className="pb-2">
                  <DialogTitle className="text-base sm:text-lg">
                    {paymentState.isActive ? t('payment_in_progress') : t('confirm_purchase')}
                  </DialogTitle>
                  <DialogDescription className="text-xs sm:text-sm">
                    {paymentState.isActive
                      ? t('complete_payment_mobile')
                      : t('review_order')
                    }
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-2">
                  {/* Payment Progress */}
                  {paymentState.isActive && paymentState.progress && (
                    <div className="p-2 bg-primary/5 rounded-lg border border-primary/20">
                      <div className="flex items-center gap-2 mb-1">
                        <div className="w-5 h-5 rounded-full bg-primary/20 flex items-center justify-center">
                          {paymentState.status === 'completed' ? (
                            <CheckCircle className="w-3 h-3 text-green-600" />
                          ) : paymentState.status === 'failed' ? (
                            <AlertCircle className="w-3 h-3 text-red-600" />
                          ) : (
                            <Clock className="w-3 h-3 text-primary" />
                          )}
                        </div>
                        <div>
                          <p className="font-medium text-foreground text-xs sm:text-sm">
                            {paymentState.progress.current_step}
                          </p>
                          <p className="text-xs text-text-subtle">
                            {t("pg.PurchaseSMS.0895")} {paymentState.progress.step} {t("pg.Contacts.0356")} {paymentState.progress.total_steps}
                          </p>
                        </div>
                      </div>

                      <Progress
                        value={paymentState.progress.percentage || 0}
                        className="w-full mb-1"
                      />

                      <div className="space-y-1">
                        <p className="text-xs text-text-subtle">{t("pg.PurchaseSMS.0896")} {paymentState.progress.next_step}</p>
                        {paymentState.orderId && (
                          <p className="text-xs text-text-subtle font-mono">
                            {t("pg.PurchaseSMS.0897")} {paymentState.orderId}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Order Details */}
                  <div className="space-y-1">
                    <div className="flex justify-between py-1 border-b border-border-subtle">
                      <span className="text-text-subtle text-xs sm:text-sm">{t('package')}</span>
                      <span className="font-medium text-xs sm:text-sm">
                        {selectedPkg?.name || t("pg.SenderNames.0592")}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-border-subtle">
                      <span className="text-text-subtle text-xs sm:text-sm">{t('sms_credits')}</span>
                      <span className="font-medium text-xs sm:text-sm">
                        {(selectedPkg?.credits || parseInt(customCredits || "0")).toLocaleString(appLocale())}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-border-subtle">
                      <span className="text-text-subtle text-xs sm:text-sm">{t('payment_method')}</span>
                      <span className="font-medium text-xs sm:text-sm">
                        {MOBILE_MONEY_PROVIDER_NAMES[detectedProvider] || t("pg.PurchaseSMS.0898")}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 text-sm sm:text-base font-semibold">
                      <span>{t('total_amount')}</span>
                      <span className="text-primary">
                        {total === null ? "—" : `TZS ${money(total)}`}
                      </span>
                    </div>
                  </div>

                  {/* Payment Instructions */}
                  {userPaymentNumber && !paymentState.isActive && (
                    <div className="mt-2 p-2 bg-primary/5 rounded-lg border border-primary/20">
                      <h4 className="font-semibold text-foreground mb-1 flex items-center gap-2 text-xs sm:text-sm">
                        <Smartphone className="w-3 h-3" />
                        {t('mobile_money_payment')}
                      </h4>
                      <div className="space-y-1">
                        <div>
                          <p className="text-xs text-text-subtle mb-1">{t('your_mobile_number')}:</p>
                          <p className="font-mono text-xs sm:text-sm font-semibold text-primary bg-background px-2 py-1 rounded border">
                            {userPaymentNumber}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-text-subtle mb-1">{t('instructions')}:</p>
                          <p className="text-xs text-foreground">
                            {t('payment_instructions_text')}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <DialogFooter className="pt-1">
                  {!paymentState.isActive ? (
                    <>
                      <Button variant="outline" onClick={() => setShowInvoice(false)} disabled={processing} className="h-8 text-xs sm:text-sm">
                        {t('cancel')}
                      </Button>
                      <Button onClick={confirmPurchase} disabled={processing} className="h-8 text-xs sm:text-sm">
                        {processing ? (
                          <>
                            <RefreshCw className="w-3 h-3 mr-1 animate-spin" />
                            {t('processing')}
                          </>
                        ) : (
                          <>
                            <CreditCard className="w-3 h-3 mr-1" />
                            {t('confirm_payment')}
                          </>
                        )}
                      </Button>
                    </>
                  ) : (
                    <Button variant="outline" onClick={() => setShowInvoice(false)} className="h-8 text-xs sm:text-sm">
                      {t('close')}
                    </Button>
                  )}
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </main>
      </div>
    </div>
  );
};

export default PurchaseSMS;
