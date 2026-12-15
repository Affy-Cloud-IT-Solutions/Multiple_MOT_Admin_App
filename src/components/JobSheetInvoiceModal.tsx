import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Dimensions,
  Platform,
  Linking,
  Share,
} from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAppTheme } from '../context/ThemeContext';
import { fonts } from '../theme/theme';
import { useAppValues, InvoiceLineItem, Invoice, InventoryItem, BASE_URL } from '../context/DataContext';
import { downloadReceiptFile } from '../utils/fileDownloader';

const { width, height } = Dimensions.get('window');

interface Props {
  visible: boolean;
  booking: any;
  onClose: () => void;
  onSuccess?: () => void;
}

export default function JobSheetInvoiceModal({ visible, booking, onClose, onSuccess }: Props) {
  const { theme } = useAppTheme();
  const {
    inventoryItems,
    fetchInventory,
    fetchBookingInvoice,
    saveBookingInvoice,
    updateInvoicePayment,
    refreshData,
    token,
    currentGarage,
  } = useAppValues();

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [markingPaid, setMarkingPaid] = useState(false);
  const [invoiceId, setInvoiceId] = useState<string>('');
  const [invoiceNumber, setInvoiceNumber] = useState<string>('');
  const [invoiceReg, setInvoiceReg] = useState<string>('');
  const [items, setItems] = useState<InvoiceLineItem[]>([]);
  const [notes, setNotes] = useState<string>('');
  const [vatRate, setVatRate] = useState<number>(20);
  const [discountType, setDiscountType] = useState<'FLAT' | 'PERCENT'>('FLAT');
  const [discountInputValue, setDiscountInputValue] = useState<string>('0');
  const [paymentStatus, setPaymentStatus] = useState<'Pending' | 'Paid'>('Pending');
  const [paymentMethod, setPaymentMethod] = useState<'Cash'>('Cash');
  const [invoiceStatus, setInvoiceStatus] = useState<'Draft' | 'Issued' | 'Paid' | 'Cancelled'>('Issued');
  const [receiptModalVisible, setReceiptModalVisible] = useState(false);
  const [viewMode, setViewMode] = useState<'editor' | 'preview'>('editor');
  const [invoiceCustMobile, setInvoiceCustMobile] = useState<string>('');
  const [invoiceCustEmail, setInvoiceCustEmail] = useState<string>('');

  // Inventory picker state
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState('ALL');

  // Custom Item Modal state
  const [customItemModalVisible, setCustomItemModalVisible] = useState(false);
  const [customDesc, setCustomDesc] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customType, setCustomType] = useState<'SERVICE' | 'LABOUR' | 'OTHER'>('SERVICE');

  const bookingId = booking?.id || booking?._id;
  const normalizedStatus = String(booking?.status || '').toLowerCase().replace(/[\s_-]/g, '');
  const isApproved = normalizedStatus === 'approved' || normalizedStatus === 'confirmed';
  const isInProgress = normalizedStatus === 'inprogress';
  const isCompleted = normalizedStatus === 'completed';

  // Load or synthesize invoice whenever modal opens
  const loadInvoiceData = useCallback(async () => {
    if (!bookingId) return;
    setLoading(true);
    try {
      // Ensure latest inventory is loaded for stock availability badges
      fetchInventory().catch(() => {});

      const res = await fetchBookingInvoice(bookingId);
      if (res.invoice) {
        const inv = res.invoice;
        setInvoiceId(inv._id || (inv as any).id || '');
        setInvoiceNumber(inv.invoiceNumber || '');
        setInvoiceReg(inv.registrationNumber || '');
        setItems(Array.isArray(inv.items) ? inv.items : []);
        setNotes(inv.notes || booking?.serviceNotes || '');
        setVatRate(inv.vatRate ?? 20);
        if (inv.discountType === 'PERCENT') {
          setDiscountType('PERCENT');
          setDiscountInputValue(String(inv.discountValue ?? 0));
        } else if (Number(inv.discountAmount) > 0) {
          setDiscountType('FLAT');
          setDiscountInputValue(String(inv.discountValue ?? inv.discountAmount));
        } else {
          setDiscountType('FLAT');
          setDiscountInputValue('0');
        }
        setPaymentStatus(inv.paymentStatus === 'Paid' ? 'Paid' : 'Pending');
        setPaymentMethod('Cash');
        setInvoiceStatus(inv.status || 'Issued');
        if (inv.customerMobile) setInvoiceCustMobile(inv.customerMobile);
        if (inv.customerEmail) setInvoiceCustEmail(inv.customerEmail);
      } else if (res.provisional) {
        const prov = res.provisional;
        setInvoiceId('');
        setInvoiceNumber('');
        setInvoiceReg(prov.registrationNumber || '');
        setItems(prov.items || []);
        setNotes(booking?.serviceNotes || '');
        setVatRate(prov.vatRate ?? 20);
        setDiscountType('FLAT');
        setDiscountInputValue('0');
        setPaymentStatus('Pending');
        setPaymentMethod('Cash');
        setInvoiceStatus('Draft');
      }
    } catch (err: any) {
      console.error('[JobSheetInvoiceModal] loadInvoice error:', err);
      Alert.alert('Notice', 'Could not fetch existing invoice. Initializing new job sheet.');
      setDiscountType('FLAT');
      setDiscountInputValue('0');
      // Fallback: initialize from booking services
      const fallbackItems: InvoiceLineItem[] = [];
      if (Array.isArray(booking?.services) && booking.services.length > 0) {
        booking.services.forEach((s: any) => {
          fallbackItems.push({
            itemType: 'SERVICE',
            description: s.name || 'Vehicle Service',
            quantity: 1,
            unit: 'service',
            unitPrice: Number(s.price) || 0,
            totalPrice: Number(s.price) || 0,
            stockDeducted: false,
            deductedQuantity: 0,
          });
        });
      } else {
        fallbackItems.push({
          itemType: 'SERVICE',
          description: booking?.serviceName || (booking?.hasMot ? 'MOT Test' : 'Vehicle Service'),
          quantity: 1,
          unit: 'service',
          unitPrice: Number(booking?.price) || 0,
          totalPrice: Number(booking?.price) || 0,
          stockDeducted: false,
          deductedQuantity: 0,
        });
      }
      if (Number((booking as any)?.deliveryFee) > 0) {
        const mobFee = Math.round(Number((booking as any).deliveryFee) * 100) / 100;
        const mobLabel = (booking as any)?.mobilityOption === 'courtesyCar'
          ? 'Courtesy Car Hire'
          : 'Vehicle Collection & Delivery';
        fallbackItems.push({
          itemType: 'OTHER',
          description: mobLabel,
          quantity: 1,
          unit: 'service',
          unitPrice: mobFee,
          totalPrice: mobFee,
          stockDeducted: false,
          deductedQuantity: 0,
        });
      }
      setItems(fallbackItems);
    } finally {
      setLoading(false);
    }
  }, [bookingId, booking, fetchBookingInvoice, fetchInventory]);

  useEffect(() => {
    if (visible && bookingId) {
      loadInvoiceData();
      setViewMode(isCompleted ? 'preview' : 'editor');
    }
  }, [visible, bookingId, isCompleted, loadInvoiceData]);

  // Derived financial calculations
  const subtotal = useMemo(() => {
    return items.reduce((acc, it) => acc + (Number(it.totalPrice) || 0), 0);
  }, [items]);

  // Validation for discount: Percentage cannot exceed 100%, Flat cannot exceed subtotal
  const discountValidation = useMemo(() => {
    const rawVal = discountInputValue.trim();
    if (!rawVal || rawVal === '0') return null;
    const num = parseFloat(rawVal);
    if (isNaN(num)) return 'Please enter a valid numeric discount';
    if (num < 0) return 'Discount cannot be negative';
    if (discountType === 'PERCENT' && num > 100) {
      return 'Percentage discount cannot exceed 100%';
    }
    if (discountType === 'FLAT' && num > subtotal) {
      return `Flat discount cannot exceed total amount (£${subtotal.toFixed(2)})`;
    }
    return null;
  }, [discountInputValue, discountType, subtotal]);

  // Derived discount amount in GBP
  const discountAmount = useMemo(() => {
    const rawVal = discountInputValue.trim();
    if (!rawVal || rawVal === '0') return 0;
    const num = parseFloat(rawVal);
    if (isNaN(num) || num <= 0 || discountValidation !== null) return 0;
    if (discountType === 'PERCENT') {
      const calculated = (subtotal * num) / 100;
      return Math.min(subtotal, Math.round(calculated * 100) / 100);
    }
    // FLAT
    return Math.min(subtotal, Math.round(num * 100) / 100);
  }, [discountInputValue, discountType, subtotal, discountValidation]);

  const vatAmount = useMemo(() => {
    const taxable = Math.max(0, subtotal - discountAmount);
    return Math.round(taxable * (vatRate / 100) * 100) / 100;
  }, [subtotal, discountAmount, vatRate]);

  const grandTotal = useMemo(() => {
    const taxable = Math.max(0, subtotal - discountAmount);
    return Math.round((taxable + vatAmount) * 100) / 100;
  }, [subtotal, discountAmount, vatAmount]);

  // Update item quantity
  const handleQuantityChange = (index: number, newQty: number) => {
    if (newQty <= 0) return;
    const currentItem = items[index];
    if (currentItem?.itemType === 'PART' && currentItem?.inventoryItemId) {
      const invItem = inventoryItems.find(i => i._id.toString() === currentItem.inventoryItemId?.toString());
      if (invItem && newQty > currentItem.quantity) {
        if (newQty > (invItem.quantity ?? 0)) {
          Alert.alert(
            'Stock Limit Exceeded',
            `Only ${invItem.quantity} unit(s) of "${invItem.name}" available in warehouse.`
          );
          return;
        }
      }
    }
    setItems(prev => {
      const copy = [...prev];
      const target = { ...copy[index] };
      target.quantity = Math.round(newQty * 100) / 100;
      target.totalPrice = Math.round(target.quantity * target.unitPrice * 100) / 100;
      copy[index] = target;
      return copy;
    });
  };

  // Update item price
  const handlePriceChange = (index: number, newPriceStr: string) => {
    const val = parseFloat(newPriceStr) || 0;
    setItems(prev => {
      const copy = [...prev];
      const target = { ...copy[index] };
      target.unitPrice = Math.max(0, val);
      target.totalPrice = Math.round(target.quantity * target.unitPrice * 100) / 100;
      copy[index] = target;
      return copy;
    });
  };

  // Remove item
  const handleRemoveItem = (index: number) => {
    setItems(prev => prev.filter((_, i) => i !== index));
  };

  // Add Part from Inventory
  const handleSelectInventoryPart = (item: InventoryItem) => {
    if (item.status === 'Inactive') {
      Alert.alert('Part Inactive', `"${item.name}" is currently marked inactive and cannot be selected.`);
      return;
    }
    if (item.status === 'Out of Stock' || (item.quantity ?? 0) <= 0) {
      Alert.alert('Out of Stock', `"${item.name}" is out of stock in the warehouse.`);
      return;
    }

    const existingIdx = items.findIndex(
      it => it.itemType === 'PART' && it.inventoryItemId && it.inventoryItemId.toString() === item._id.toString()
    );

    if (existingIdx !== -1) {
      // Check stock before incrementing
      const currentQty = items[existingIdx].quantity;
      if (currentQty + 1 > (item.quantity ?? 0)) {
        Alert.alert('Stock Limit', `Cannot add more units. Only ${item.quantity} units of "${item.name}" available.`);
        return;
      }
      handleQuantityChange(existingIdx, currentQty + 1);
    } else {
      // Add new part item
      const price = Number(item.sellingPrice) || 0;
      const newItem: InvoiceLineItem = {
        itemType: 'PART',
        inventoryItemId: item._id,
        partNumber: item.partNumber || '',
        description: item.name,
        quantity: 1,
        unit: item.unit || 'piece',
        unitPrice: price,
        totalPrice: price,
        stockDeducted: false,
        deductedQuantity: 0,
      };
      setItems(prev => [...prev, newItem]);
    }
    setPickerVisible(false);
  };

  // Add Custom Service / Labour
  const handleAddCustomItem = () => {
    if (!customDesc.trim()) {
      Alert.alert('Required', 'Please enter a description for the service or labour.');
      return;
    }
    const price = Math.max(0, parseFloat(customPrice) || 0);
    const newItem: InvoiceLineItem = {
      itemType: customType,
      description: customDesc.trim(),
      quantity: 1,
      unit: customType === 'LABOUR' ? 'hr' : 'item',
      unitPrice: price,
      totalPrice: price,
      stockDeducted: false,
      deductedQuantity: 0,
    };
    setItems(prev => [...prev, newItem]);
    setCustomDesc('');
    setCustomPrice('');
    setCustomItemModalVisible(false);
  };

  // Core save execution
  const executeSave = async (options: { markStarted?: boolean; markCompleted?: boolean } = {}) => {
    if (!bookingId) return;
    if (items.length === 0) {
      Alert.alert('Empty Job Sheet', 'Please add at least one service or part item to the invoice.');
      return;
    }

    if (discountValidation) {
      Alert.alert('Invalid Discount', discountValidation);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        items,
        notes,
        vatRate,
        discountType,
        discountValue: parseFloat(discountInputValue) || 0,
        discountAmount,
        paymentStatus,
        paymentMethod: 'Cash',
        status: options.markCompleted ? 'Issued' : invoiceStatus,
        markServiceStarted: !!options.markStarted,
        markServiceCompleted: !!options.markCompleted,
      };

      const result = await saveBookingInvoice(bookingId, payload);
      const generatedInv = result.invoice;
      setInvoiceId(generatedInv._id || (generatedInv as any).id || '');
      setInvoiceNumber(generatedInv.invoiceNumber);
      setInvoiceStatus(generatedInv.status || (paymentStatus === 'Paid' ? 'Paid' : 'Issued'));

      if (options.markCompleted) {
        Alert.alert(
          'Service Completed',
          `Service completed! Itemized receipt #${generatedInv.invoiceNumber} (£${generatedInv.grandTotal.toFixed(2)}) has been generated.`,
          [
            {
              text: '📥 Download PDF',
              onPress: () => {
                handleDownloadReceipt();
              },
            },
            {
              text: 'View Receipt',
              onPress: () => {
                setViewMode('preview');
              },
            },
            {
              text: 'Done',
              onPress: () => {
                if (onSuccess) onSuccess();
                onClose();
              },
            },
          ]
        );
      } else {
        const msg = options.markStarted
          ? 'Service started! Vehicle is now In Progress in the workshop.'
          : 'Job sheet and parts saved successfully. Stock updated.';
        Alert.alert('Saved', msg, [
          {
            text: 'OK',
            onPress: () => {
              if (onSuccess) onSuccess();
              onClose();
            },
          },
        ]);
      }
    } catch (error: any) {
      console.error('[JobSheetInvoiceModal] Save error:', error);
      Alert.alert('Save Failed', error?.message || 'Could not save invoice.');
    } finally {
      setSaving(false);
    }
  };

  // 1-tap Mark Paid directly from Preview bar
  const handleMarkAsPaid = async () => {
    if (paymentStatus === 'Paid' || markingPaid) return;
    setMarkingPaid(true);
    try {
      if (invoiceId) {
        await updateInvoicePayment(invoiceId, { paymentStatus: 'Paid', paymentMethod: 'Cash' });
      } else if (bookingId) {
        const payload = {
          items,
          notes,
          vatRate,
          discountType,
          discountValue: parseFloat(discountInputValue) || 0,
          discountAmount,
          paymentStatus: 'Paid',
          paymentMethod: 'Cash',
          status: 'Paid',
          markServiceStarted: false,
          markServiceCompleted: isCompleted,
        };
        const result = await saveBookingInvoice(bookingId, payload);
        if (result?.invoice) {
          setInvoiceId(result.invoice._id || (result.invoice as any).id || '');
          setInvoiceNumber(result.invoice.invoiceNumber || invoiceNumber);
        }
      }
      setPaymentStatus('Paid');
      setInvoiceStatus('Paid');
      if (onSuccess) onSuccess();
      Alert.alert(
        'Payment Confirmed ✓',
        'Invoice marked as Paid and confirmation email sent to customer!'
      );
    } catch (err: any) {
      Alert.alert('Payment Update Failed', err?.message || 'Could not mark invoice as paid.');
    } finally {
      setMarkingPaid(false);
    }
  };

  // Download official A4 Tax Invoice PDF directly to device Files / Downloads
  const handleDownloadReceipt = async () => {
    const targetId = invoiceId || invoiceNumber || bookingId;
    if (!targetId) {
      Alert.alert('No Invoice', 'Please save or complete the service first to generate the tax invoice.');
      return;
    }
    const safeName = `Tax_Invoice_${(invoiceNumber || bookingId || 'bill').replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    const url = invoiceId || invoiceNumber
      ? `${BASE_URL}/invoices/${encodeURIComponent(invoiceId || invoiceNumber)}/download`
      : `${BASE_URL}/invoices/booking/${encodeURIComponent(bookingId)}/download`;
    await downloadReceiptFile({
      url,
      fileName: safeName,
      title: `Tax Invoice ${invoiceNumber || ''}`,
      mimeType: 'application/pdf',
    });
  };

  // Plain-text sharing for WhatsApp / SMS / thermal share
  const handleShareReceipt = async () => {
    try {
      const garageName = (currentGarage as any)?.garageName || currentGarage?.name || 'GARAGE WORKSHOP';
      const lines = [
        `================================`,
        `${garageName}`,
        `RECEIPT / TAX INVOICE`,
        `Receipt #: ${invoiceNumber || 'INV-DRAFT'}`,
        `Date: ${new Date().toLocaleDateString('en-GB')}`,
        `Vehicle: ${regText} (${makeModelText})`,
        `Customer: ${customerName}`,
        ...(displayMobile ? [`Phone: ${displayMobile}`] : []),
        ...(displayEmail ? [`Email: ${displayEmail}`] : []),
        `--------------------------------`,
        ...items.map(it => `${it.description} x${it.quantity} - £${Number(it.totalPrice || 0).toFixed(2)}`),
        `--------------------------------`,
        `Subtotal (Excl. VAT): £${subtotal.toFixed(2)}`,
        ...(discountAmount > 0
          ? [`Discount (${discountType === 'PERCENT' ? `${discountInputValue}% OFF` : 'FLAT OFF'}): -£${discountAmount.toFixed(2)}`]
          : []),
        `UK VAT (${vatRate}%): £${vatAmount.toFixed(2)}`,
        `GRAND TOTAL: £${grandTotal.toFixed(2)}`,
        `--------------------------------`,
        `Payment Method: CASH ONLY`,
        `Payment Status: ${paymentStatus === 'Paid' ? 'PAID IN CASH' : 'CASH DUE ON COLLECTION'}`,
        ...(notes ? [`Notes: ${notes}`] : []),
        `================================`,
        `Thank you for choosing ${garageName}!`,
      ];
      await Share.share({
        title: `Receipt #${invoiceNumber || 'INV'} - ${regText}`,
        message: lines.join('\n'),
      });
    } catch (err) {}
  };

  // Filtered inventory items for picker
  const filteredInventory = useMemo(() => {
    return inventoryItems.filter(item => {
      if (pickerCategory !== 'ALL' && item.category !== pickerCategory) {
        return false;
      }
      if (pickerSearch.trim()) {
        const q = pickerSearch.toLowerCase().trim();
        const matchName = (item.name || '').toLowerCase().includes(q);
        const matchPart = (item.partNumber || '').toLowerCase().includes(q);
        const matchCat = (item.category || '').toLowerCase().includes(q);
        return matchName || matchPart || matchCat;
      }
      return true;
    });
  }, [inventoryItems, pickerCategory, pickerSearch]);

  const inventoryCategories = useMemo(() => {
    const set = new Set<string>();
    inventoryItems.forEach(it => {
      if (it.category) set.add(it.category);
    });
    return Array.from(set);
  }, [inventoryItems]);

  const regText = String(
    invoiceReg || booking?.registrationNumber || booking?.vrn || booking?.vehicle?.registrationNumber || 'VRN'
  ).toUpperCase();
  const makeModelText = booking?.makeModel || '';
  const customerName =
    booking?.customerName ||
    (booking?.customer ? `${booking.customer.firstName || ''} ${booking.customer.lastName || ''}`.trim() : '') ||
    'Customer';
  const rawCustomerMobile =
    booking?.customerMobile ||
    booking?.customerPhone ||
    booking?.mobile ||
    booking?.phone ||
    booking?.customer?.mobile ||
    booking?.customer?.phone ||
    '';
  const rawCustomerEmail =
    booking?.customerEmail ||
    booking?.email ||
    booking?.customer?.email ||
    '';
  const displayMobile = invoiceCustMobile || rawCustomerMobile;
  const displayEmail = invoiceCustEmail || rawCustomerEmail;

  // Extract vehicle CC tier bracket and clean make/model
  let engineBracketStr = (booking as any)?.engineBracket || '';
  if (!engineBracketStr && makeModelText.includes('[')) {
    const match = makeModelText.match(/\[(.*?)\]/);
    if (match) engineBracketStr = match[1];
  }
  const CC_NAMES: Record<string, string> = {
    'up_to_1200': '0 - 1200cc Bracket',
    '1201_to_1500': '1201 - 1500cc Bracket',
    '1501_to_2000': '1501 - 2000cc Bracket',
    '2001_to_2400': '2001 - 2400cc Bracket',
    '2401_to_3500': '2401 - 3500cc Bracket',
    '3501_plus': '3501cc+ Bracket',
  };
  const formattedEngineTier = CC_NAMES[engineBracketStr] || (engineBracketStr ? `${engineBracketStr.replace(/_/g, ' ')} Bracket` : 'Standard CC Tier');

  const cleanMakeModel = makeModelText
    .replace(/\[.*?\]/g, '')
    .replace(/- Slot:.*$/i, '')
    .replace(/\| Mobility:.*$/i, '')
    .replace(/& Service:.*$/i, '')
    .trim();

  const garageName = ((currentGarage as any)?.garageName || currentGarage?.name || 'MOT SERVICE CENTRE');
  const garageAddress = [currentGarage?.address, currentGarage?.city, currentGarage?.postcode].filter(Boolean).join(', ');
  const garagePhone = currentGarage?.phone;
  const garageEmail = currentGarage?.email;
  const vtsNumber = currentGarage?.vtsNumber;

  const receiptDate = booking?.date ? new Date(booking.date).toLocaleDateString('en-GB') : new Date().toLocaleDateString('en-GB');
  const bookingRef = `REF-${String(bookingId || '000000').slice(-6).toUpperCase()}`;
  const isPaid = paymentStatus === 'Paid';

  // Render official A4 Tax Invoice document preview
  const renderInvoiceDocument = () => (
    <View style={styles.invoiceA4Card}>
      {/* 1. OnDoorCarService Blue Header Band */}
      <View style={styles.brandHeaderBand}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={styles.brandTitleText}>ONDOORCARSERVICE</Text>
          <Text style={styles.brandSubTitleText}>OFFICIAL UK AUTOMOTIVE SERVICE & MOT NETWORK</Text>
          <Text style={styles.brandBadgeText}>CERTIFIED WORKSHOP PARTNER</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.invoiceHeadingText}>VAT TAX INVOICE</Text>
          <Text style={styles.vatRateSubText}>Standard UK Rate @ 20%</Text>
          <Text style={styles.invoiceNumberHighlight}>
            #{invoiceNumber || 'INV-DRAFT'}
          </Text>
        </View>
      </View>
      <View style={styles.brandAccentLine} />

      {/* 2. Metadata Ribbon Bar */}
      <View style={styles.metadataRibbon}>
        <View style={styles.metaRibbonItem}>
          <Text style={styles.metaRibbonLabel}>TAX DATE</Text>
          <Text style={styles.metaRibbonValue}>{receiptDate}</Text>
        </View>
        <View style={styles.metaRibbonDivider} />
        <View style={styles.metaRibbonItem}>
          <Text style={styles.metaRibbonLabel}>BOOKING REF</Text>
          <Text style={styles.metaRibbonValue}>{bookingRef}</Text>
        </View>
        <View style={styles.metaRibbonDivider} />
        <View style={styles.metaRibbonItem}>
          <Text style={styles.metaRibbonLabel}>SETTLEMENT</Text>
          <Text style={styles.metaRibbonValue}>Cash / Card</Text>
        </View>
        <View style={styles.metaRibbonDivider} />
        <View style={[styles.invStatusPill, isPaid ? styles.invStatusPillPaid : styles.invStatusPillDue]}>
          <Text style={[styles.invStatusPillText, isPaid ? styles.invStatusPillTextPaid : styles.invStatusPillTextDue]}>
            {isPaid ? 'PAID ✓' : 'PAYMENT DUE'}
          </Text>
        </View>
      </View>

      {/* 3. Entity Information Cards */}
      <View style={styles.entityContainer}>
        {/* Service Provider / Workshop */}
        <View style={styles.entityCard}>
          <View style={styles.entityCardHeader}>
            <Text style={styles.entityCardHeaderText}>SERVICE PROVIDER / WORKSHOP</Text>
          </View>
          <View style={styles.entityCardBody}>
            <Text style={styles.garageNameText}>{garageName.toUpperCase()}</Text>
            {garageAddress ? <Text style={styles.entityBodyText}>{garageAddress}</Text> : null}
            {garagePhone ? <Text style={styles.entityBodyMuted}>Tel: {garagePhone}</Text> : null}
            {garageEmail ? <Text style={styles.entityBodyMuted}>Email: {garageEmail}</Text> : null}
            {vtsNumber ? (
              <Text style={styles.entityVtsBadge}>MOT Station VTS: {vtsNumber}</Text>
            ) : null}
          </View>
        </View>

        {/* Customer / Vehicle Specification */}
        <View style={styles.entityCard}>
          <View style={styles.entityCardHeader}>
            <Text style={styles.entityCardHeaderText}>BILLED TO / VEHICLE SPECIFICATION</Text>
          </View>
          <View style={styles.entityCardBody}>
            <Text style={styles.customerNameText}>{customerName}</Text>
            {displayMobile ? <Text style={styles.entityBodyMuted}>Tel: {displayMobile}</Text> : null}
            {displayEmail ? <Text style={styles.entityBodyMuted}>Email: {displayEmail}</Text> : null}

            {/* DVLA Yellow Plate & CC Spec */}
            <View style={styles.vehicleSpecRow}>
              <View style={styles.ukVrnPlateBox}>
                <Text style={styles.ukVrnPlateText}>{regText}</Text>
              </View>
              <View style={{ flex: 1, marginLeft: 8 }}>
                <Text style={styles.vehicleModelText} numberOfLines={1}>
                  {cleanMakeModel || 'Customer Vehicle'}
                </Text>
                <Text style={styles.engineTierText} numberOfLines={1}>
                  {formattedEngineTier}
                </Text>
              </View>
            </View>
          </View>
        </View>
      </View>

      {/* 4. Tabular Line Items */}
      <View style={styles.tableCard}>
        {/* Table Header */}
        <View style={styles.tableHeaderRow}>
          <Text style={[styles.tableColHeader, { width: 22, textAlign: 'center' }]}>#</Text>
          <Text style={[styles.tableColHeader, { flex: 1, paddingLeft: 4 }]}>ITEM / SERVICE</Text>
          <Text style={[styles.tableColHeader, { width: 68, textAlign: 'center' }]}>TIER</Text>
          <Text style={[styles.tableColHeader, { width: 34, textAlign: 'center' }]}>QTY</Text>
          <Text style={[styles.tableColHeader, { width: 62, textAlign: 'right' }]}>UNIT (EX)</Text>
          <Text style={[styles.tableColHeader, { width: 64, textAlign: 'right' }]}>TOTAL</Text>
        </View>

        {/* Rows */}
        {items.length === 0 ? (
          <View style={{ paddingVertical: 14, alignItems: 'center', backgroundColor: '#F8FAFC' }}>
            <Text style={{ fontSize: 11, color: '#9CA3AF', fontStyle: 'italic' }}>
              No items added yet. Switch to "Job Sheet" tab to add parts or services.
            </Text>
          </View>
        ) : (
          items.map((it, idx) => {
            const catLabel = (it as any).category || (it.description?.toLowerCase().includes('mot') ? 'MOT' : 'Servicing');
            const isEven = idx % 2 === 0;
            return (
              <View key={idx} style={[styles.tableRow, isEven ? styles.tableRowEven : styles.tableRowOdd]}>
                <Text style={[styles.tableCellIndex, { width: 22 }]}>{idx + 1}</Text>
                <View style={{ flex: 1, paddingHorizontal: 4 }}>
                  <Text style={styles.tableCellDesc}>{it.description}</Text>
                  {it.partNumber ? (
                    <Text style={styles.tableCellPartNum}>Part: {it.partNumber}</Text>
                  ) : null}
                </View>
                <View style={{ width: 68, alignItems: 'center' }}>
                  <View style={styles.catBadge}>
                    <Text style={styles.catBadgeText} numberOfLines={1}>{catLabel}</Text>
                  </View>
                </View>
                <Text style={[styles.tableCellQty, { width: 34 }]}>{it.quantity || 1}</Text>
                <Text style={[styles.tableCellPrice, { width: 62 }]}>£{Number(it.unitPrice || 0).toFixed(2)}</Text>
                <Text style={[styles.tableCellTotal, { width: 64 }]}>£{Number(it.totalPrice || 0).toFixed(2)}</Text>
              </View>
            );
          })
        )}
      </View>

      {/* 5. Financial Summary & Notes */}
      <View style={styles.financialSection}>
        {/* Left: Terms & Notes */}
        <View style={styles.termsCol}>
          <Text style={styles.termsHeading}>PAYMENT & SETTLEMENT TERMS</Text>
          <Text style={styles.termsBody}>
            Settlement via Cash or Card on vehicle collection. Vehicle inspected under OnDoorCarService UK partner standards.
          </Text>
          {notes ? (
            <View style={styles.technicianNotesBox}>
              <Text style={styles.technicianNotesTitle}>Technician Notes:</Text>
              <Text style={styles.technicianNotesContent}>{notes}</Text>
            </View>
          ) : null}
          <View style={styles.signatureBox}>
            <View style={styles.signatureLine} />
            <Text style={styles.signatureLabel}>Authorized Workshop Stamp / Signature</Text>
          </View>
        </View>

        {/* Right: Totals Calculation */}
        <View style={styles.totalsCol}>
          <View style={styles.totalsLine}>
            <Text style={styles.totalsLineKey}>Net Subtotal:</Text>
            <Text style={styles.totalsLineVal}>£{subtotal.toFixed(2)}</Text>
          </View>
          {discountAmount > 0 ? (
            <View style={styles.totalsLine}>
              <Text style={[styles.totalsLineKey, { color: '#DC2626' }]}>
                Discount {discountType === 'PERCENT' ? `(${discountInputValue}% OFF)` : '(FLAT)'}:
              </Text>
              <Text style={[styles.totalsLineVal, { color: '#DC2626' }]}>-£{discountAmount.toFixed(2)}</Text>
            </View>
          ) : null}
          <View style={styles.totalsLine}>
            <Text style={styles.totalsLineKey}>UK VAT ({vatRate}%):</Text>
            <Text style={styles.totalsLineVal}>£{vatAmount.toFixed(2)}</Text>
          </View>

          {/* Solid Grand Total Box */}
          <View style={styles.invGrandTotalBanner}>
            <View>
              <Text style={styles.invGrandTotalLabel}>TOTAL PAYABLE</Text>
              <Text style={styles.invGrandTotalSub}>Inc. UK 20% VAT</Text>
            </View>
            <Text style={styles.invGrandTotalAmount}>£{grandTotal.toFixed(2)}</Text>
          </View>
        </View>
      </View>

      {/* 6. OnDoorCarService Watermark & Legal Footer */}
      <View style={styles.bluemarkFooter}>
        <View style={styles.footerBlueDivider} />
        <Text style={styles.footerWatermarkTitle}>
          ★ ONDOORCARSERVICE UK • OFFICIAL AUTOMOTIVE TAX INVOICE ★
        </Text>
        <Text style={styles.footerSecurityText}>
          🔒 Digital Security Seal: ODCS-{String(invoiceNumber || bookingRef).replace(/[^a-zA-Z0-9]/g, '')} • HMRC UK VAT Compliant
        </Text>
        <Text style={styles.footerLegalText}>
          Standard A4 printable tax invoice format. Meets statutory UK VAT criteria for automotive servicing and DVSA vehicle records.
        </Text>
      </View>
    </View>
  );

  return (
    <Modal
      animationType="slide"
      transparent={true}
      visible={visible}
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={[styles.sheetContainer, { backgroundColor: theme.colors.card }]}>
          {/* Header Bar */}
          <View style={[styles.headerBar, { borderBottomColor: theme.colors.border }]}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <MaterialCommunityIcons name="file-document-edit-outline" size={22} color={theme.colors.secondary} style={{ marginRight: 6 }} />
                <Text style={[styles.headerTitle, { color: theme.colors.text }]}>Workshop Job Sheet & Invoice</Text>
              </View>
              {invoiceNumber ? (
                <Text style={styles.invoiceNumberPill}>#{invoiceNumber}</Text>
              ) : (
                <Text style={[styles.draftBadge, { color: theme.colors.placeholder }]}>New Draft Job Sheet</Text>
              )}
            </View>

            <TouchableOpacity
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.colors.background }]}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <MaterialCommunityIcons name="close" size={20} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          {/* Segmented View Mode Tabs: [ Job Sheet & Parts ] | [ 🧾 Receipt Slip Preview ] */}
          <View style={[styles.viewModeSwitcher, { borderBottomColor: theme.colors.border, backgroundColor: theme.colors.background }]}>
            <TouchableOpacity
              onPress={() => setViewMode('editor')}
              style={[
                styles.viewModeTab,
                viewMode === 'editor' && { borderBottomColor: theme.colors.secondary, borderBottomWidth: 2, backgroundColor: theme.colors.card }
              ]}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name="format-list-checks"
                size={15}
                color={viewMode === 'editor' ? theme.colors.secondary : theme.colors.placeholder}
                style={{ marginRight: 5 }}
              />
              <Text style={[
                styles.viewModeTabText,
                {
                  color: viewMode === 'editor' ? theme.colors.secondary : theme.colors.placeholder,
                  fontFamily: viewMode === 'editor' ? fonts.bold : fonts.medium,
                }
              ]}>
                Job Sheet & Parts ({items.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setViewMode('preview')}
              style={[
                styles.viewModeTab,
                viewMode === 'preview' && { borderBottomColor: '#10B981', borderBottomWidth: 2, backgroundColor: theme.colors.card }
              ]}
              activeOpacity={0.8}
            >
              <MaterialCommunityIcons
                name="receipt"
                size={15}
                color={viewMode === 'preview' ? '#10B981' : theme.colors.placeholder}
                style={{ marginRight: 5 }}
              />
              <Text style={[
                styles.viewModeTabText,
                {
                  color: viewMode === 'preview' ? '#012652' : theme.colors.placeholder,
                  fontFamily: viewMode === 'preview' ? fonts.bold : fonts.medium,
                }
              ]}>
                📄 Tax Invoice (A4)
              </Text>
            </TouchableOpacity>
          </View>

          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={theme.colors.secondary} />
              <Text style={[styles.loadingText, { color: theme.colors.placeholder }]}>Loading Job Sheet & Stock Data...</Text>
            </View>
          ) : viewMode === 'preview' ? (
            /* ========================================================== */
            /* INLINE LIVE A4 TAX INVOICE PREVIEW */
            /* ========================================================== */
            <View style={{ flex: 1 }}>
              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={styles.invoiceScrollContent}
                showsVerticalScrollIndicator={false}
              >
                {renderInvoiceDocument()}
              </ScrollView>

              {/* Invoice View Bottom Action Bar */}
              <View style={[styles.receiptActionsBar, { borderTopColor: theme.colors.border }]}>
                {paymentStatus !== 'Paid' ? (
                  <TouchableOpacity
                    onPress={handleMarkAsPaid}
                    disabled={markingPaid}
                    style={[styles.receiptShareBtn, { backgroundColor: '#10B981', borderColor: '#10B981' }]}
                    activeOpacity={0.8}
                  >
                    {markingPaid ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <MaterialCommunityIcons name="check-decagram" size={16} color="#FFFFFF" style={{ marginRight: 4 }} />
                        <Text style={[styles.receiptShareBtnText, { color: '#FFFFFF' }]}>Mark Paid</Text>
                      </>
                    )}
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  onPress={handleDownloadReceipt}
                  style={[styles.receiptPrintBtn, { backgroundColor: '#012652' }]}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="file-pdf-box" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.receiptActionBtnText} numberOfLines={1}>📥 A4 PDF</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleShareReceipt}
                  style={[styles.receiptShareBtn, { borderColor: theme.colors.border, backgroundColor: theme.colors.background }]}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons name="share-variant-outline" size={17} color={theme.colors.text} style={{ marginRight: 4 }} />
                  <Text style={[styles.receiptShareBtnText, { color: theme.colors.text }]}>Share</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={{ flex: 1 }}>
              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
              >
              {/* Vehicle & Customer Identity Card */}
              <View style={[styles.vehicleCard, { backgroundColor: theme.colors.background, borderColor: theme.colors.border }]}>
                <View style={styles.vehicleHeaderRow}>
                  {/* UK License Plate */}
                  <View style={styles.ukPlate}>
                    <View style={styles.ukFlag}>
                      <Text style={styles.ukFlagText}>🇬🇧</Text>
                      <Text style={styles.ukTag}>UK</Text>
                    </View>
                    <Text style={styles.plateText}>{regText}</Text>
                  </View>

                  <View style={{ alignItems: 'flex-end' }}>
                    <View style={[
                      styles.statusPill,
                      { backgroundColor: isCompleted ? '#10B98120' : isInProgress ? '#8B5CF620' : '#1677FF20' }
                    ]}>
                      <Text style={[
                        styles.statusPillText,
                        { color: isCompleted ? '#10B981' : isInProgress ? '#8B5CF6' : '#1677FF' }
                      ]}>
                        {booking?.status || 'Scheduled'}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={styles.metaRow}>
                  <Text style={[styles.makeModelText, { color: theme.colors.text }]}>
                    {makeModelText || 'Vehicle Details Not Set'}
                  </Text>
                  <Text style={[styles.customerText, { color: theme.colors.placeholder }]}>
                    👤 {customerName}
                    {displayMobile ? ` • 📞 ${displayMobile}` : ''}
                    {displayEmail ? ` • ✉️ ${displayEmail}` : ''}
                  </Text>
                </View>
              </View>

              {/* Items Section */}
              <View style={styles.sectionHeaderRow}>
                <View style={styles.sectionTitleWrap}>
                  <MaterialCommunityIcons name="format-list-checks" size={17} color={theme.colors.secondary} style={{ marginRight: 5 }} />
                  <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
                    Items & Parts ({items.length})
                  </Text>
                </View>

                <View style={styles.sectionActionBtns}>
                  <TouchableOpacity
                    onPress={() => setPickerVisible(true)}
                    style={[styles.addPartBtn, { backgroundColor: '#10B981' }]}
                    activeOpacity={0.8}
                  >
                    <MaterialCommunityIcons name="cube-send" size={13} color="#FFFFFF" style={{ marginRight: 3 }} />
                    <Text style={styles.addPartBtnText}>+ Part</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => setCustomItemModalVisible(true)}
                    style={[styles.addCustomBtn, { borderColor: theme.colors.secondary, backgroundColor: theme.colors.secondary + '12' }]}
                    activeOpacity={0.8}
                  >
                    <MaterialCommunityIcons name="plus" size={13} color={theme.colors.secondary} style={{ marginRight: 2 }} />
                    <Text style={[styles.addCustomBtnText, { color: theme.colors.secondary }]}>+ Service</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Items Table / List */}
              {items.length === 0 ? (
                <View style={[styles.emptyItemsBox, { borderColor: theme.colors.border }]}>
                  <MaterialCommunityIcons name="cart-off" size={32} color={theme.colors.placeholder} />
                  <Text style={[styles.emptyItemsText, { color: theme.colors.placeholder }]}>
                    No items on this job sheet yet. Add services or parts fitted to this vehicle.
                  </Text>
                </View>
              ) : (
                items.map((item, idx) => {
                  const isPart = item.itemType === 'PART';
                  // Lookup inventory item for real-time stock info
                  const invItem = isPart && item.inventoryItemId
                    ? inventoryItems.find(i => i._id.toString() === item.inventoryItemId?.toString())
                    : null;

                  return (
                    <View
                      key={idx}
                      style={[styles.itemCard, { backgroundColor: theme.colors.background, borderColor: theme.colors.border }]}
                    >
                      <View style={styles.itemTopRow}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                          <View style={[
                            styles.itemTypeTag,
                            {
                              backgroundColor: isPart ? '#10B98120' : item.itemType === 'LABOUR' ? '#8B5CF620' : '#1677FF20',
                              borderColor: isPart ? '#10B981' : item.itemType === 'LABOUR' ? '#8B5CF6' : '#1677FF',
                            }
                          ]}>
                            <Text style={[
                              styles.itemTypeTagText,
                              { color: isPart ? '#10B981' : item.itemType === 'LABOUR' ? '#8B5CF6' : '#1677FF' }
                            ]}>
                              {item.itemType}
                            </Text>
                          </View>
                          <Text style={[styles.itemDescription, { color: theme.colors.text }]} numberOfLines={1}>
                            {item.description}
                          </Text>
                        </View>

                        <TouchableOpacity
                          onPress={() => handleRemoveItem(idx)}
                          style={styles.trashBtn}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <MaterialCommunityIcons name="trash-can-outline" size={17} color="#EF4444" />
                        </TouchableOpacity>
                      </View>

                      {/* Stock availability badge if part */}
                      {isPart && (
                        <View style={styles.partDetailsRow}>
                          {item.partNumber ? (
                            <Text style={[styles.partNumberText, { color: theme.colors.placeholder }]}>
                              Part #: {item.partNumber}
                            </Text>
                          ) : null}
                          {invItem ? (
                            <View style={[
                              styles.stockBadge,
                              { backgroundColor: invItem.quantity > 0 ? '#10B98115' : '#EF444415' }
                            ]}>
                              <MaterialCommunityIcons
                                name={invItem.quantity > 0 ? 'check-circle' : 'alert-circle'}
                                size={12}
                                color={invItem.quantity > 0 ? '#10B981' : '#EF4444'}
                                style={{ marginRight: 3 }}
                              />
                              <Text style={{
                                fontSize: 10.5,
                                fontFamily: fonts.bold,
                                color: invItem.quantity > 0 ? '#10B981' : '#EF4444',
                              }}>
                                Warehouse: {invItem.quantity} {invItem.unit || 'units'} available
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      )}

                      {/* Price & Quantity Controls */}
                      <View style={styles.itemBottomRow}>
                        <View style={styles.qtyControlRow}>
                          <Text style={[styles.controlLabel, { color: theme.colors.placeholder }]}>Qty:</Text>
                          <TouchableOpacity
                            onPress={() => handleQuantityChange(idx, Math.max(1, item.quantity - 1))}
                            style={[styles.qtyBtn, { borderColor: theme.colors.border }]}
                          >
                            <MaterialCommunityIcons name="minus" size={14} color={theme.colors.text} />
                          </TouchableOpacity>
                          <Text style={[styles.qtyValueText, { color: theme.colors.text }]}>
                            {item.quantity}
                          </Text>
                          <TouchableOpacity
                            onPress={() => handleQuantityChange(idx, item.quantity + 1)}
                            style={[styles.qtyBtn, { borderColor: theme.colors.border }]}
                          >
                            <MaterialCommunityIcons name="plus" size={14} color={theme.colors.text} />
                          </TouchableOpacity>
                          <Text style={{ fontSize: 11, color: theme.colors.placeholder, marginLeft: 4 }}>
                            {item.unit || ''}
                          </Text>
                        </View>

                        <View style={styles.priceInputsRow}>
                          <Text style={[styles.controlLabel, { color: theme.colors.placeholder }]}>Unit (£):</Text>
                          <TextInput
                            style={[styles.priceInput, { color: theme.colors.text, borderColor: theme.colors.border }]}
                            keyboardType="numeric"
                            value={String(item.unitPrice)}
                            onChangeText={(val) => handlePriceChange(idx, val)}
                          />
                          <Text style={[styles.totalPriceText, { color: theme.colors.text }]}>
                            = £{Number(item.totalPrice || 0).toFixed(2)}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })
              )}

              {/* Discount Section */}
              <View style={[styles.settingsCard, { backgroundColor: theme.colors.background, borderColor: theme.colors.border }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <MaterialCommunityIcons name="tag-outline" size={17} color={theme.colors.primary} style={{ marginRight: 6 }} />
                    <Text style={[styles.summaryCardTitle, { color: theme.colors.text, marginBottom: 0 }]}>
                      Discount
                    </Text>
                  </View>
                  {discountAmount > 0 && !discountValidation ? (
                    <View style={{ backgroundColor: '#10B98118', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12 }}>
                      <Text style={{ fontSize: 11, fontFamily: fonts.bold, color: '#10B981' }}>
                        -£{discountAmount.toFixed(2)} Applied
                      </Text>
                    </View>
                  ) : null}
                </View>

                {/* Unified Input with Switcher Embedded Inside */}
                <View
                  style={[
                    styles.discountInputBox,
                    {
                      backgroundColor: theme.colors.card,
                      borderColor: discountValidation ? '#EF4444' : theme.colors.border,
                    }
                  ]}
                >
                  <Text style={[styles.discountCurrencyPrefix, { color: discountValidation ? '#EF4444' : theme.colors.placeholder }]}>
                    {discountType === 'FLAT' ? '£' : '%'}
                  </Text>
                  <TextInput
                    style={[styles.discountInputField, { color: theme.colors.text }]}
                    keyboardType="decimal-pad"
                    placeholder={discountType === 'FLAT' ? '0.00' : '0'}
                    placeholderTextColor={theme.colors.placeholder}
                    value={discountInputValue}
                    onChangeText={(val) => {
                      const sanitized = val.replace(/[^0-9.]/g, '');
                      const parts = sanitized.split('.');
                      if (parts.length > 2) return;
                      setDiscountInputValue(sanitized);
                    }}
                  />
                  {discountInputValue !== '' && discountInputValue !== '0' && (
                    <TouchableOpacity
                      onPress={() => setDiscountInputValue('0')}
                      style={styles.discountClearBtn}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <MaterialCommunityIcons name="close-circle" size={17} color={theme.colors.placeholder} />
                    </TouchableOpacity>
                  )}

                  {/* Switcher inside the input */}
                  <View style={[styles.embeddedSwitcher, { backgroundColor: theme.colors.background, borderColor: theme.colors.border }]}>
                    <TouchableOpacity
                      onPress={() => setDiscountType('FLAT')}
                      style={[
                        styles.embeddedSwitchBtn,
                        discountType === 'FLAT' && [styles.embeddedSwitchBtnActive, { backgroundColor: theme.colors.primary }]
                      ]}
                      activeOpacity={0.7}
                    >
                      <MaterialCommunityIcons
                        name="currency-gbp"
                        size={12}
                        color={discountType === 'FLAT' ? '#FFFFFF' : theme.colors.placeholder}
                        style={{ marginRight: 2 }}
                      />
                      <Text
                        style={[
                          styles.embeddedSwitchText,
                          { color: discountType === 'FLAT' ? '#FFFFFF' : theme.colors.placeholder }
                        ]}
                      >
                        FLAT
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => setDiscountType('PERCENT')}
                      style={[
                        styles.embeddedSwitchBtn,
                        discountType === 'PERCENT' && [styles.embeddedSwitchBtnActive, { backgroundColor: theme.colors.primary }]
                      ]}
                      activeOpacity={0.7}
                    >
                      <MaterialCommunityIcons
                        name="percent"
                        size={11}
                        color={discountType === 'PERCENT' ? '#FFFFFF' : theme.colors.placeholder}
                        style={{ marginRight: 2 }}
                      />
                      <Text
                        style={[
                          styles.embeddedSwitchText,
                          { color: discountType === 'PERCENT' ? '#FFFFFF' : theme.colors.placeholder }
                        ]}
                      >
                        % OFF
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Validation and Feedback row */}
                {discountValidation ? (
                  <View style={styles.validationErrorRow}>
                    <MaterialCommunityIcons name="alert-circle" size={14} color="#EF4444" style={{ marginRight: 4 }} />
                    <Text style={styles.validationErrorText}>{discountValidation}</Text>
                  </View>
                ) : discountAmount > 0 ? (
                  <View style={styles.appliedSuccessRow}>
                    <MaterialCommunityIcons name="check-circle" size={14} color="#10B981" style={{ marginRight: 4 }} />
                    <Text style={styles.appliedSuccessText}>
                      {discountType === 'PERCENT'
                        ? `${discountInputValue}% applied — Savings: £${discountAmount.toFixed(2)}`
                        : `£${discountAmount.toFixed(2)} flat discount applied`}
                    </Text>
                  </View>
                ) : null}
              </View>

              {/* Financial Summary Card */}
              <View style={[styles.summaryCard, { backgroundColor: theme.colors.background, borderColor: theme.colors.border }]}>
                <Text style={[styles.summaryCardTitle, { color: theme.colors.text }]}>Financial Breakdown</Text>
                
                <View style={styles.summaryRow}>
                  <Text style={[styles.summaryLabel, { color: theme.colors.placeholder }]}>Subtotal (Excl. VAT):</Text>
                  <Text style={[styles.summaryVal, { color: theme.colors.text }]}>£{subtotal.toFixed(2)}</Text>
                </View>

                {discountAmount > 0 ? (
                  <View style={styles.summaryRow}>
                    <Text style={[styles.summaryLabel, { color: '#DC2626' }]}>
                      Discount {discountType === 'PERCENT' ? `(${discountInputValue}% OFF)` : '(FLAT OFF)'}:
                    </Text>
                    <Text style={[styles.summaryVal, { color: '#DC2626', fontFamily: fonts.bold }]}>
                      -£{discountAmount.toFixed(2)}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.summaryRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={[styles.summaryLabel, { color: theme.colors.placeholder }]}>Standard UK VAT ({vatRate}%):</Text>
                  </View>
                  <Text style={[styles.summaryVal, { color: theme.colors.text }]}>£{vatAmount.toFixed(2)}</Text>
                </View>

                <View style={[styles.summaryRow, styles.grandTotalRow, { borderTopColor: theme.colors.border }]}>
                  <Text style={[styles.grandTotalLabel, { color: theme.colors.text }]}>Grand Total Payable:</Text>
                  <Text style={styles.grandTotalVal}>£{grandTotal.toFixed(2)}</Text>
                </View>
              </View>

              {/* Payment Status & Method Selector */}
              <View style={[styles.settingsCard, { backgroundColor: theme.colors.background, borderColor: theme.colors.border }]}>
                <Text style={[styles.summaryCardTitle, { color: theme.colors.text, marginBottom: 8 }]}>Payment Details</Text>

                <Text style={[styles.inputSubLabel, { color: theme.colors.placeholder }]}>Payment Method:</Text>
                <View style={styles.chipsRow}>
                  <View
                    style={[
                      styles.selectorChip,
                      {
                        backgroundColor: '#10B981',
                        borderColor: '#10B981',
                        flexDirection: 'row',
                        alignItems: 'center',
                      }
                    ]}
                  >
                    <MaterialCommunityIcons name="cash" size={15} color="#FFFFFF" style={{ marginRight: 4 }} />
                    <Text style={[styles.selectorChipText, { color: '#FFFFFF', fontFamily: fonts.bold }]}>
                      Cash Only
                    </Text>
                  </View>
                </View>

                <Text style={[styles.inputSubLabel, { color: theme.colors.placeholder, marginTop: 8 }]}>Payment Status:</Text>
                <View style={styles.chipsRow}>
                  <TouchableOpacity
                    onPress={() => setPaymentStatus('Paid')}
                    style={[
                      styles.selectorChip,
                      {
                        backgroundColor: paymentStatus === 'Paid' ? '#10B981' : theme.colors.card,
                        borderColor: paymentStatus === 'Paid' ? '#10B981' : theme.colors.border,
                      }
                    ]}
                  >
                    <Text style={[styles.selectorChipText, { color: paymentStatus === 'Paid' ? '#FFFFFF' : theme.colors.text }]}>
                      ✅ Cash Paid
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => setPaymentStatus('Pending')}
                    style={[
                      styles.selectorChip,
                      {
                        backgroundColor: paymentStatus === 'Pending' ? '#F59E0B' : theme.colors.card,
                        borderColor: paymentStatus === 'Pending' ? '#F59E0B' : theme.colors.border,
                      }
                    ]}
                  >
                    <Text style={[styles.selectorChipText, { color: paymentStatus === 'Pending' ? '#FFFFFF' : theme.colors.text }]}>
                      ⏳ Cash Due on Collection
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Workshop Technician Notes */}
                <Text style={[styles.inputSubLabel, { color: theme.colors.placeholder, marginTop: 10 }]}>Technician / Service Notes:</Text>
                <TextInput
                  style={[styles.notesInput, { color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}
                  placeholder="Notes for customer (e.g. Brake pads replaced, tyre pressures adjusted to 32 PSI)..."
                  placeholderTextColor={theme.colors.placeholder}
                  value={notes}
                  onChangeText={setNotes}
                  multiline
                  numberOfLines={2}
                />
              </View>
            </ScrollView>

            {/* Action Footer Buttons */}
            <View style={[styles.footerBar, { borderTopColor: theme.colors.border }]}>
              <TouchableOpacity
                onPress={() => executeSave()}
                disabled={saving || loading}
                style={[styles.footerSecondaryBtn, { borderColor: theme.colors.border }]}
                activeOpacity={0.7}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={theme.colors.text} />
                ) : (
                  <Text style={[styles.footerSecondaryBtnText, { color: theme.colors.text }]}>
                    Save Sheet
                  </Text>
                )}
              </TouchableOpacity>

              {isApproved && (
                <TouchableOpacity
                  onPress={() => executeSave({ markStarted: true })}
                  disabled={saving || loading}
                  style={[styles.footerPrimaryBtn, { backgroundColor: '#8B5CF6' }]}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="play-circle" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.footerPrimaryBtnText}>Start Service</Text>
                </TouchableOpacity>
              )}

              {(!isApproved && !isCompleted) && (
                <TouchableOpacity
                  onPress={() => executeSave({ markCompleted: true })}
                  disabled={saving || loading}
                  style={[styles.footerPrimaryBtn, { backgroundColor: '#10B981' }]}
                  activeOpacity={0.8}
                >
                  {saving ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <MaterialCommunityIcons name="check-circle" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                      <Text style={styles.footerPrimaryBtnText}>Complete Service</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              {isCompleted && (
                <TouchableOpacity
                  onPress={() => executeSave()}
                  disabled={saving || loading}
                  style={[styles.footerPrimaryBtn, { backgroundColor: theme.colors.secondary }]}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="content-save" size={14} color="#FFFFFF" style={{ marginRight: 4 }} />
                  <Text style={styles.footerPrimaryBtnText}>Update</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
      </View>

        {/* ============================================================== */}
        {/* SUB-MODAL: LIVE INVENTORY PARTS PICKER */}
        {/* ============================================================== */}
        <Modal
          animationType="fade"
          transparent={true}
          visible={pickerVisible}
          onRequestClose={() => setPickerVisible(false)}
        >
          <View style={styles.pickerOverlay}>
            <View style={[styles.pickerBox, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
              <View style={styles.pickerHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <MaterialCommunityIcons name="cube-send" size={20} color="#10B981" style={{ marginRight: 6 }} />
                  <Text style={[styles.pickerTitle, { color: theme.colors.text }]}>Add Part from Inventory</Text>
                </View>
                <TouchableOpacity onPress={() => setPickerVisible(false)}>
                  <MaterialCommunityIcons name="close" size={20} color={theme.colors.text} />
                </TouchableOpacity>
              </View>

              {/* Search & Filter */}
              <View style={[styles.pickerSearchRow, { backgroundColor: theme.colors.background, borderColor: theme.colors.border }]}>
                <MaterialCommunityIcons name="magnify" size={18} color={theme.colors.placeholder} style={{ marginRight: 6 }} />
                <TextInput
                  style={[styles.pickerSearchInput, { color: theme.colors.text }]}
                  placeholder="Search parts by name, part # or category..."
                  placeholderTextColor={theme.colors.placeholder}
                  value={pickerSearch}
                  onChangeText={setPickerSearch}
                />
              </View>

              {/* Category Filter Chips */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryScroll}>
                <TouchableOpacity
                  onPress={() => setPickerCategory('ALL')}
                  style={[
                    styles.catChip,
                    {
                      backgroundColor: pickerCategory === 'ALL' ? '#10B981' : theme.colors.background,
                      borderColor: pickerCategory === 'ALL' ? '#10B981' : theme.colors.border,
                    }
                  ]}
                >
                  <Text style={{ fontSize: 11, fontFamily: fonts.bold, color: pickerCategory === 'ALL' ? '#FFFFFF' : theme.colors.text }}>
                    All Categories
                  </Text>
                </TouchableOpacity>
                {inventoryCategories.map(cat => (
                  <TouchableOpacity
                    key={cat}
                    onPress={() => setPickerCategory(cat)}
                    style={[
                      styles.catChip,
                      {
                        backgroundColor: pickerCategory === cat ? '#10B981' : theme.colors.background,
                        borderColor: pickerCategory === cat ? '#10B981' : theme.colors.border,
                      }
                    ]}
                  >
                    <Text style={{ fontSize: 11, fontFamily: fonts.bold, color: pickerCategory === cat ? '#FFFFFF' : theme.colors.text }}>
                      {cat}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {/* Items List */}
              <ScrollView style={{ maxHeight: height * 0.45 }} showsVerticalScrollIndicator={false}>
                {filteredInventory.length === 0 ? (
                  <View style={{ padding: 24, alignItems: 'center' }}>
                    <Text style={{ color: theme.colors.placeholder, fontSize: 13 }}>No matching parts found in inventory.</Text>
                  </View>
                ) : (
                  filteredInventory.map(item => {
                    const isInactive = item.status === 'Inactive';
                    const isOutOfStock = item.status === 'Out of Stock' || (item.quantity ?? 0) <= 0;
                    const isUnavailable = isInactive || isOutOfStock;

                    return (
                      <TouchableOpacity
                        key={item._id}
                        disabled={isUnavailable}
                        onPress={() => handleSelectInventoryPart(item)}
                        style={[
                          styles.pickerItemRow,
                          {
                            borderBottomColor: theme.colors.border + '60',
                            opacity: isUnavailable ? 0.45 : 1,
                            backgroundColor: isUnavailable ? (theme.dark ? '#1F293740' : '#F3F4F660') : 'transparent',
                          }
                        ]}
                        activeOpacity={isUnavailable ? 1 : 0.7}
                      >
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
                            <Text
                              style={[
                                styles.pickerItemName,
                                {
                                  color: isUnavailable ? theme.colors.placeholder : theme.colors.text,
                                  textDecorationLine: isUnavailable ? 'line-through' : 'none',
                                }
                              ]}
                            >
                              {item.name}
                            </Text>
                            {isUnavailable && (
                              <View
                                style={[
                                  styles.disabledTag,
                                  { backgroundColor: isInactive ? '#6B728020' : '#EF444420' }
                                ]}
                              >
                                <Text style={{ fontSize: 9, fontFamily: fonts.bold, color: isInactive ? '#6B7280' : '#EF4444' }}>
                                  {isInactive ? 'INACTIVE' : 'OUT OF STOCK'}
                                </Text>
                              </View>
                            )}
                          </View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                            {item.partNumber ? (
                              <Text style={[styles.pickerItemPart, { color: theme.colors.placeholder }]}>
                                Part: {item.partNumber} •{' '}
                              </Text>
                            ) : null}
                            <Text style={{ fontSize: 11, color: theme.colors.placeholder }}>
                              {item.category}
                            </Text>
                          </View>
                        </View>

                        <View style={{ alignItems: 'flex-end', marginLeft: 8 }}>
                          <Text style={[styles.pickerItemPrice, { color: isUnavailable ? theme.colors.placeholder : theme.colors.text }]}>
                            £{Number(item.sellingPrice || 0).toFixed(2)}
                          </Text>
                          <View style={[
                            styles.stockCountTag,
                            { backgroundColor: isUnavailable ? '#EF444415' : '#10B98115' }
                          ]}>
                            <Text style={{
                              fontSize: 10,
                              fontFamily: fonts.bold,
                              color: isUnavailable ? '#EF4444' : '#10B981'
                            }}>
                              {isInactive ? 'Disabled' : isOutOfStock ? '0 in stock' : `Stock: ${item.quantity} ${item.unit || ''}`}
                            </Text>
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* ============================================================== */}
        {/* SUB-MODAL: ADD CUSTOM SERVICE / LABOUR */}
        {/* ============================================================== */}
        <Modal
          animationType="fade"
          transparent={true}
          visible={customItemModalVisible}
          onRequestClose={() => setCustomItemModalVisible(false)}
        >
          <View style={styles.pickerOverlay}>
            <View style={[styles.pickerBox, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
              <View style={styles.pickerHeader}>
                <Text style={[styles.pickerTitle, { color: theme.colors.text }]}>Add Service or Labour</Text>
                <TouchableOpacity onPress={() => setCustomItemModalVisible(false)}>
                  <MaterialCommunityIcons name="close" size={20} color={theme.colors.text} />
                </TouchableOpacity>
              </View>

              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
                {(['SERVICE', 'LABOUR', 'OTHER'] as const).map(t => (
                  <TouchableOpacity
                    key={t}
                    onPress={() => setCustomType(t)}
                    style={[
                      styles.catChip,
                      {
                        backgroundColor: customType === t ? theme.colors.secondary : theme.colors.background,
                        borderColor: customType === t ? theme.colors.secondary : theme.colors.border,
                      }
                    ]}
                  >
                    <Text style={{ fontSize: 11, fontFamily: fonts.bold, color: customType === t ? '#FFFFFF' : theme.colors.text }}>
                      {t}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TextInput
                style={[styles.modalInput, { color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.background }]}
                placeholder="Description (e.g. Brake Fluid Flush, Labour 1.5 hrs)..."
                placeholderTextColor={theme.colors.placeholder}
                value={customDesc}
                onChangeText={setCustomDesc}
              />

              <TextInput
                style={[styles.modalInput, { color: theme.colors.text, borderColor: theme.colors.border, backgroundColor: theme.colors.background, marginTop: 8 }]}
                placeholder="Price (£)"
                placeholderTextColor={theme.colors.placeholder}
                keyboardType="numeric"
                value={customPrice}
                onChangeText={setCustomPrice}
              />

              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
                <TouchableOpacity
                  onPress={() => setCustomItemModalVisible(false)}
                  style={[styles.modalBtn, { backgroundColor: theme.colors.background, borderWidth: 1, borderColor: theme.colors.border }]}
                >
                  <Text style={{ color: theme.colors.text, fontFamily: fonts.semiBold }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleAddCustomItem}
                  style={[styles.modalBtn, { backgroundColor: theme.colors.secondary }]}
                >
                  <Text style={{ color: '#FFFFFF', fontFamily: fonts.bold }}>Add to Job Sheet</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {/* ============================================================== */}
        {/* SUB-MODAL: THERMAL PRINTABLE RECEIPT BILL PREVIEW */}
        {/* ============================================================== */}
        <Modal
          animationType="slide"
          transparent={true}
          visible={receiptModalVisible}
          onRequestClose={() => setReceiptModalVisible(false)}
        >
          <View style={styles.receiptOverlay}>
            <View style={[styles.receiptContainer, { backgroundColor: theme.colors.card }]}>
              {/* Receipt Top Actions Bar */}
              <View style={[styles.receiptTopBar, { borderBottomColor: theme.colors.border }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <MaterialCommunityIcons name="file-document-outline" size={20} color="#012652" style={{ marginRight: 6 }} />
                  <Text style={[styles.receiptTopBarTitle, { color: theme.colors.text }]}>
                    Official UK Tax Invoice (A4)
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setReceiptModalVisible(false)}
                  style={[styles.closeBtn, { backgroundColor: theme.colors.background }]}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <MaterialCommunityIcons name="close" size={20} color={theme.colors.text} />
                </TouchableOpacity>
              </View>

              {/* Scrollable A4 Tax Invoice Document */}
              <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={styles.invoiceScrollContent}
                showsVerticalScrollIndicator={false}
              >
                {renderInvoiceDocument()}
              </ScrollView>

              {/* Receipt Bottom Action Buttons */}
              <View style={[styles.receiptActionsBar, { borderTopColor: theme.colors.border }]}>
                <TouchableOpacity
                  onPress={handleDownloadReceipt}
                  style={[styles.receiptPrintBtn, { backgroundColor: '#012652' }]}
                  activeOpacity={0.8}
                >
                  <MaterialCommunityIcons name="file-pdf-box" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.receiptActionBtnText}>📥 Download Official A4 Invoice (PDF)</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleShareReceipt}
                  style={[styles.receiptShareBtn, { borderColor: theme.colors.border, backgroundColor: theme.colors.background }]}
                  activeOpacity={0.7}
                >
                  <MaterialCommunityIcons name="share-variant-outline" size={17} color={theme.colors.text} style={{ marginRight: 4 }} />
                  <Text style={[styles.receiptShareBtnText, { color: theme.colors.text }]}>Share</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    width: '100%',
    height: '92%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  headerTitle: {
    fontSize: 16,
    fontFamily: fonts.bold,
  },
  invoiceNumberPill: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#10B981',
    marginTop: 2,
  },
  draftBadge: {
    fontSize: 11,
    fontFamily: fonts.regular,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13,
    fontFamily: fonts.medium,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  vehicleCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  vehicleHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  ukPlate: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFD200',
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#111827',
    overflow: 'hidden',
    paddingRight: 8,
  },
  ukFlag: {
    backgroundColor: '#00247D',
    paddingHorizontal: 5,
    paddingVertical: 3,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  ukFlagText: {
    fontSize: 8,
  },
  ukTag: {
    color: '#FFFFFF',
    fontSize: 8,
    fontFamily: fonts.bold,
    lineHeight: 9,
  },
  plateText: {
    fontSize: 14,
    fontFamily: fonts.bold,
    color: '#111827',
    letterSpacing: 1.2,
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusPillText: {
    fontSize: 11,
    fontFamily: fonts.bold,
  },
  metaRow: {
    marginTop: 2,
  },
  makeModelText: {
    fontSize: 13,
    fontFamily: fonts.bold,
  },
  customerText: {
    fontSize: 11.5,
    marginTop: 2,
    fontFamily: fonts.regular,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
    marginTop: 4,
  },
  sectionTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },
  sectionActionBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 14,
    fontFamily: fonts.bold,
  },
  addPartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
  },
  addPartBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontFamily: fonts.bold,
  },
  addCustomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
  },
  addCustomBtnText: {
    fontSize: 11,
    fontFamily: fonts.bold,
    marginLeft: 2,
  },
  emptyItemsBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 10,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyItemsText: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 18,
  },
  itemCard: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    marginBottom: 8,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  itemTypeTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 0.8,
    marginRight: 6,
  },
  itemTypeTagText: {
    fontSize: 9.5,
    fontFamily: fonts.bold,
  },
  itemDescription: {
    fontSize: 13,
    fontFamily: fonts.semiBold,
    flex: 1,
  },
  trashBtn: {
    padding: 4,
  },
  partDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    marginBottom: 4,
  },
  partNumberText: {
    fontSize: 10.5,
    fontFamily: fonts.medium,
  },
  stockBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  itemBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 0.5,
    borderTopColor: 'rgba(150, 150, 150, 0.15)',
  },
  qtyControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  controlLabel: {
    fontSize: 11,
    fontFamily: fonts.regular,
    marginRight: 4,
  },
  qtyBtn: {
    width: 24,
    height: 24,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyValueText: {
    fontSize: 12,
    fontFamily: fonts.bold,
    marginHorizontal: 6,
  },
  priceInputsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  priceInput: {
    height: 28,
    width: 60,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontSize: 11.5,
    fontFamily: fonts.bold,
    textAlign: 'center',
  },
  totalPriceText: {
    fontSize: 12.5,
    fontFamily: fonts.bold,
    marginLeft: 6,
  },
  summaryCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginTop: 8,
    marginBottom: 12,
  },
  summaryCardTitle: {
    fontSize: 13,
    fontFamily: fonts.bold,
    marginBottom: 6,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 3,
  },
  summaryLabel: {
    fontSize: 12,
    fontFamily: fonts.regular,
  },
  summaryVal: {
    fontSize: 12,
    fontFamily: fonts.semiBold,
  },
  grandTotalRow: {
    marginTop: 6,
    paddingTop: 8,
    borderTopWidth: 1.5,
  },
  grandTotalLabel: {
    fontSize: 14,
    fontFamily: fonts.bold,
  },
  grandTotalVal: {
    fontSize: 18,
    fontFamily: fonts.bold,
    color: '#10B981',
  },
  settingsCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 16,
  },
  discountInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 9,
    height: 44,
    paddingLeft: 10,
    paddingRight: 4,
    paddingVertical: 2,
  },
  discountCurrencyPrefix: {
    fontSize: 16,
    fontFamily: fonts.bold,
    marginRight: 4,
  },
  discountInputField: {
    flex: 1,
    height: '100%',
    fontSize: 15,
    fontFamily: fonts.semiBold,
    paddingVertical: 0,
  },
  discountClearBtn: {
    padding: 4,
    marginRight: 4,
  },
  embeddedSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 7,
    borderWidth: 1,
    padding: 2,
    gap: 2,
  },
  embeddedSwitchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 5,
  },
  embeddedSwitchBtnActive: {
    // Active styling applied inline with theme
  },
  embeddedSwitchText: {
    fontSize: 11,
    fontFamily: fonts.bold,
  },
  validationErrorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  validationErrorText: {
    color: '#EF4444',
    fontSize: 11,
    fontFamily: fonts.semiBold,
  },
  appliedSuccessRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  appliedSuccessText: {
    color: '#10B981',
    fontSize: 11,
    fontFamily: fonts.semiBold,
  },
  inputSubLabel: {
    fontSize: 11,
    fontFamily: fonts.semiBold,
    marginBottom: 4,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  selectorChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
  },
  selectorChipText: {
    fontSize: 11,
    fontFamily: fonts.semiBold,
  },
  notesInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    minHeight: 50,
    textAlignVertical: 'top',
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    gap: 8,
  },
  footerSecondaryBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerSecondaryBtnText: {
    fontSize: 12,
    fontFamily: fonts.semiBold,
  },
  footerPrimaryBtn: {
    flex: 1.2,
    flexDirection: 'row',
    paddingVertical: 11,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontFamily: fonts.bold,
  },
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  pickerBox: {
    width: '100%',
    maxHeight: '80%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  pickerTitle: {
    fontSize: 15,
    fontFamily: fonts.bold,
  },
  pickerSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 38,
    marginBottom: 8,
  },
  pickerSearchInput: {
    flex: 1,
    fontSize: 12,
    height: 38,
  },
  categoryScroll: {
    paddingVertical: 4,
    gap: 6,
    marginBottom: 8,
  },
  catChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
  },
  pickerItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 0.8,
  },
  pickerItemName: {
    fontSize: 13,
    fontFamily: fonts.semiBold,
  },
  pickerItemPart: {
    fontSize: 11,
    fontFamily: fonts.medium,
  },
  pickerItemPrice: {
    fontSize: 13,
    fontFamily: fonts.bold,
  },
  stockCountTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginTop: 2,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  modalBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
  },
  headerReceiptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  disabledTag: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 3,
  },
  receiptOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  receiptContainer: {
    width: '100%',
    maxHeight: '90%',
    borderRadius: 14,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
  },
  receiptTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  receiptTopBarTitle: {
    fontSize: 15,
    fontFamily: fonts.bold,
  },
  invoiceScrollContent: {
    paddingHorizontal: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  // Corporate A4 Card Styling
  invoiceA4Card: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
    paddingBottom: 14,
  },
  brandHeaderBand: {
    backgroundColor: '#012652',
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandAccentLine: {
    height: 3,
    backgroundColor: '#1677FF',
    width: '100%',
  },
  brandTitleText: {
    fontSize: 15,
    fontFamily: fonts.bold,
    color: '#FFFFFF',
    letterSpacing: 0.8,
  },
  brandSubTitleText: {
    fontSize: 8,
    fontFamily: fonts.semiBold,
    color: '#93C5FD',
    marginTop: 2,
    letterSpacing: 0.3,
  },
  brandBadgeText: {
    fontSize: 7.5,
    fontFamily: fonts.bold,
    color: '#60A5FA',
    marginTop: 2,
  },
  invoiceHeadingText: {
    fontSize: 13,
    fontFamily: fonts.bold,
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  vatRateSubText: {
    fontSize: 8,
    fontFamily: fonts.regular,
    color: '#93C5FD',
    marginTop: 1,
  },
  invoiceNumberHighlight: {
    fontSize: 10.5,
    fontFamily: fonts.bold,
    color: '#FDE047',
    marginTop: 3,
  },
  metadataRibbon: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  metaRibbonItem: {
    flex: 1,
  },
  metaRibbonLabel: {
    fontSize: 7.5,
    fontFamily: fonts.bold,
    color: '#64748B',
    letterSpacing: 0.4,
  },
  metaRibbonValue: {
    fontSize: 9.5,
    fontFamily: fonts.bold,
    color: '#0F172A',
    marginTop: 1,
  },
  metaRibbonDivider: {
    width: 1,
    height: 20,
    backgroundColor: '#CBD5E1',
    marginHorizontal: 8,
  },
  invStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
  },
  invStatusPillPaid: {
    backgroundColor: '#ECFDF5',
    borderColor: '#10B981',
  },
  invStatusPillDue: {
    backgroundColor: '#FFFBEB',
    borderColor: '#F59E0B',
  },
  invStatusPillText: {
    fontSize: 8.5,
    fontFamily: fonts.bold,
  },
  invStatusPillTextPaid: {
    color: '#065F46',
  },
  invStatusPillTextDue: {
    color: '#B45309',
  },
  entityContainer: {
    flexDirection: 'row',
    paddingHorizontal: 10,
    paddingTop: 10,
    gap: 8,
  },
  entityCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  entityCardHeader: {
    backgroundColor: '#012652',
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  entityCardHeaderText: {
    fontSize: 7,
    fontFamily: fonts.bold,
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  entityCardBody: {
    padding: 8,
  },
  garageNameText: {
    fontSize: 10.5,
    fontFamily: fonts.bold,
    color: '#012652',
    marginBottom: 2,
  },
  customerNameText: {
    fontSize: 10.5,
    fontFamily: fonts.bold,
    color: '#0F172A',
    marginBottom: 2,
  },
  entityBodyText: {
    fontSize: 8.5,
    fontFamily: fonts.regular,
    color: '#334155',
    lineHeight: 12,
  },
  entityBodyMuted: {
    fontSize: 8,
    fontFamily: fonts.regular,
    color: '#64748B',
    marginTop: 1,
  },
  entityVtsBadge: {
    fontSize: 7.5,
    fontFamily: fonts.bold,
    color: '#0284C7',
    marginTop: 3,
  },
  vehicleSpecRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    paddingTop: 5,
    borderTopWidth: 0.5,
    borderTopColor: '#E2E8F0',
  },
  ukVrnPlateBox: {
    backgroundColor: '#FFD200',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: '#000000',
  },
  ukVrnPlateText: {
    fontSize: 9.5,
    fontFamily: fonts.bold,
    color: '#000000',
    letterSpacing: 0.8,
  },
  vehicleModelText: {
    fontSize: 8.5,
    fontFamily: fonts.bold,
    color: '#0F172A',
  },
  engineTierText: {
    fontSize: 7.5,
    fontFamily: fonts.bold,
    color: '#1677FF',
    marginTop: 1,
  },
  tableCard: {
    marginHorizontal: 10,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 6,
    overflow: 'hidden',
  },
  tableHeaderRow: {
    backgroundColor: '#012652',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 6,
  },
  tableColHeader: {
    fontSize: 7.5,
    fontFamily: fonts.bold,
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: '#E2E8F0',
  },
  tableRowEven: {
    backgroundColor: '#FFFFFF',
  },
  tableRowOdd: {
    backgroundColor: '#F8FAFC',
  },
  tableCellIndex: {
    fontSize: 8,
    fontFamily: fonts.regular,
    color: '#64748B',
    textAlign: 'center',
  },
  tableCellDesc: {
    fontSize: 9.5,
    fontFamily: fonts.bold,
    color: '#0F172A',
  },
  tableCellPartNum: {
    fontSize: 7.5,
    fontFamily: fonts.regular,
    color: '#64748B',
    marginTop: 1,
  },
  catBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 3,
  },
  catBadgeText: {
    fontSize: 7,
    fontFamily: fonts.bold,
    color: '#1E40AF',
  },
  tableCellQty: {
    fontSize: 9,
    fontFamily: fonts.semiBold,
    color: '#0F172A',
    textAlign: 'center',
  },
  tableCellPrice: {
    fontSize: 9,
    fontFamily: fonts.regular,
    color: '#334155',
    textAlign: 'right',
  },
  tableCellTotal: {
    fontSize: 9.5,
    fontFamily: fonts.bold,
    color: '#0F172A',
    textAlign: 'right',
  },
  financialSection: {
    flexDirection: 'row',
    paddingHorizontal: 10,
    marginTop: 10,
    gap: 8,
  },
  termsCol: {
    flex: 1.1,
  },
  termsHeading: {
    fontSize: 7.5,
    fontFamily: fonts.bold,
    color: '#012652',
    letterSpacing: 0.3,
  },
  termsBody: {
    fontSize: 7.5,
    fontFamily: fonts.regular,
    color: '#475569',
    marginTop: 2,
    lineHeight: 11,
  },
  technicianNotesBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 4,
    padding: 5,
    marginTop: 6,
  },
  technicianNotesTitle: {
    fontSize: 7,
    fontFamily: fonts.bold,
    color: '#012652',
  },
  technicianNotesContent: {
    fontSize: 7.5,
    fontFamily: fonts.regular,
    color: '#334155',
    marginTop: 1,
  },
  signatureBox: {
    marginTop: 12,
  },
  signatureLine: {
    height: 1,
    backgroundColor: '#94A3B8',
    width: '85%',
  },
  signatureLabel: {
    fontSize: 6.5,
    fontFamily: fonts.regular,
    color: '#94A3B8',
    marginTop: 2,
  },
  totalsCol: {
    flex: 0.9,
    justifyContent: 'flex-start',
  },
  totalsLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  totalsLineKey: {
    fontSize: 8.5,
    fontFamily: fonts.regular,
    color: '#475569',
  },
  totalsLineVal: {
    fontSize: 9,
    fontFamily: fonts.bold,
    color: '#0F172A',
  },
  invGrandTotalBanner: {
    backgroundColor: '#012652',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 7,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  invGrandTotalLabel: {
    fontSize: 7.5,
    fontFamily: fonts.bold,
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  invGrandTotalSub: {
    fontSize: 6.5,
    fontFamily: fonts.regular,
    color: '#93C5FD',
  },
  invGrandTotalAmount: {
    fontSize: 13,
    fontFamily: fonts.bold,
    color: '#FDE047',
  },
  bluemarkFooter: {
    marginHorizontal: 10,
    marginTop: 12,
    paddingTop: 8,
    alignItems: 'center',
  },
  footerBlueDivider: {
    height: 1.5,
    backgroundColor: '#012652',
    width: '100%',
    marginBottom: 6,
  },
  footerWatermarkTitle: {
    fontSize: 7.5,
    fontFamily: fonts.bold,
    color: '#012652',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  footerSecurityText: {
    fontSize: 7,
    fontFamily: fonts.regular,
    color: '#475569',
    marginTop: 3,
    textAlign: 'center',
  },
  footerLegalText: {
    fontSize: 6.5,
    fontFamily: fonts.regular,
    color: '#94A3B8',
    marginTop: 2,
    textAlign: 'center',
    lineHeight: 9,
  },
  receiptActionsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  receiptPrintBtn: {
    flex: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 8,
  },
  receiptActionBtnText: {
    fontSize: 12.5,
    fontFamily: fonts.bold,
    color: '#FFFFFF',
  },
  receiptShareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  receiptShareBtnText: {
    fontSize: 12,
    fontFamily: fonts.semiBold,
  },
  footerReceiptBtn: {
    flex: 1.2,
    flexDirection: 'row',
    paddingVertical: 11,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerReceiptBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontFamily: fonts.bold,
  },
  viewModeSwitcher: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  viewModeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  viewModeTabActive: {},
  viewModeTabText: {
    fontSize: 12.5,
  },
  footerPreviewBtn: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
