import { useMemo, useRef, useState, useEffect } from 'react';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import logoImage from './assets/zillgen-logo.jpg';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ||
  (window.location.hostname.endsWith('.onrender.com')
    ? 'https://memo-backend-2wrb.onrender.com/api'
    : 'http://localhost:5000/api');
const ORDER_NUMBER_PREFIX = 'ZG-ORD-2026';
const PDF_MAX_SIZE_BYTES = 2 * 1024 * 1024;
const PDF_QUALITY_STEPS = [0.84, 0.76, 0.68, 0.6];
const currencyFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const monthFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
});
const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const generateInvoiceNumber = () => {
  const year = new Date().getFullYear();
  const randomNum = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
  return `ZG-INV-${year}-${randomNum}`;
};

const formatCurrency = (value) => currencyFormatter.format(Number(value || 0));

const getRecordDate = (record) => {
  const rawDate = record.createdAt || record.invoiceDate;
  if (!rawDate) return null;
  const date = new Date(rawDate);
  return Number.isNaN(date.getTime()) ? null : date;
};

const formatDate = (value) => {
  if (!value) return 'Not set';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date);
};

const toDateInputValue = (value) => {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

const getRecordId = (record) => {
  if (!record?._id) return '';
  if (typeof record._id === 'string') return record._id;
  return record._id.$oid || String(record._id);
};

const initialMemo = {
  customerName: '',
  customerAddress: '',
  invoiceNumber: generateInvoiceNumber(),
  invoiceDate: '',
  paymentDueDate: '',
  reference: '',
  signatureName: '',
  orderNumberSuffix: '0001',
  vatPercent: '0',
  discount: '0',
  deliveryCharge: '0',
  items: [
    {
      id: 1,
      description: '',
      category: '',
      size: '',
      quantity: '',
      unitPrice: '',
    },
  ],
};

const getOrderNumberSuffix = (record) => {
  if (record.orderNumberSuffix) return String(record.orderNumberSuffix);
  const match = String(record.orderNumber || '').match(/(\d+)$/);
  return match ? match[1] : '0001';
};

const createMemoFromRecord = (record) => {
  const items = Array.isArray(record.items) && record.items.length ? record.items : initialMemo.items;

  return {
    ...initialMemo,
    customerName: record.customerName || '',
    customerAddress: record.customerAddress || '',
    invoiceNumber: record.invoiceNumber || generateInvoiceNumber(),
    invoiceDate: toDateInputValue(record.invoiceDate),
    paymentDueDate: toDateInputValue(record.paymentDueDate),
    reference: record.reference || '',
    signatureName: record.signatureName || '',
    orderNumberSuffix: getOrderNumberSuffix(record),
    vatPercent: String(record.vatPercent ?? initialMemo.vatPercent),
    discount: String(record.discount ?? record.discountAmount ?? '0'),
    deliveryCharge: String(record.deliveryCharge ?? '0'),
    items: items.map((item, index) => ({
      id: item.id || index + 1,
      description: item.description || '',
      category: item.category || '',
      size: item.size || '',
      quantity: item.quantity === 0 ? '0' : String(item.quantity || ''),
      unitPrice: item.unitPrice === 0 ? '0' : String(item.unitPrice || ''),
    })),
  };
};

const createBlankMemo = () => ({
  ...initialMemo,
  invoiceNumber: generateInvoiceNumber(),
  items: initialMemo.items.map((item) => ({ ...item })),
});

function App() {
  const [memo, setMemo] = useState(() => createBlankMemo());
  const [isCreated, setIsCreated] = useState(false);
  const [nextId, setNextId] = useState(2);
  const [saveStatus, setSaveStatus] = useState('');
  const [records, setRecords] = useState([]);
  const [showRecords, setShowRecords] = useState(false);
  const [recordsStatus, setRecordsStatus] = useState('');
  const [isLoadingRecords, setIsLoadingRecords] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [downloadAfterPreview, setDownloadAfterPreview] = useState(false);
  const memoRef = useRef(null);

  useEffect(() => {
    if (memo.invoiceNumber === '') {
      setMemo((prev) => ({ ...prev, invoiceNumber: generateInvoiceNumber() }));
    }
  }, []);

  const orderNumber = `${ORDER_NUMBER_PREFIX}-${memo.orderNumberSuffix || '0001'}`;

  const subtotal = useMemo(() => {
    return memo.items.reduce((sum, item) => {
      const q = Number(item.quantity || 0);
      const p = Number(item.unitPrice || 0);
      return sum + q * p;
    }, 0);
  }, [memo.items]);

  const vatAmount = useMemo(() => {
    const percent = Number(memo.vatPercent || 0);
    return subtotal * (percent / 100);
  }, [subtotal, memo.vatPercent]);

  const discountAmount = useMemo(() => Number(memo.discount || 0), [memo.discount]);
  const deliveryCharge = useMemo(() => Number(memo.deliveryCharge || 0), [memo.deliveryCharge]);

  const total = useMemo(
    () => subtotal + vatAmount + deliveryCharge - discountAmount,
    [subtotal, vatAmount, deliveryCharge, discountAmount]
  );

  const recordsByMonth = useMemo(() => {
    const groups = new Map();

    records.forEach((record) => {
      const recordDate = getRecordDate(record);
      const monthKey = recordDate
        ? `${recordDate.getFullYear()}-${String(recordDate.getMonth() + 1).padStart(2, '0')}`
        : 'unknown';
      const monthLabel = recordDate ? monthFormatter.format(recordDate) : 'Unknown month';

      if (!groups.has(monthKey)) {
        groups.set(monthKey, {
          key: monthKey,
          label: monthLabel,
          timestamp: recordDate ? recordDate.getTime() : 0,
          invoices: [],
        });
      }

      groups.get(monthKey).invoices.push(record);
    });

    return [...groups.values()].sort((a, b) => b.timestamp - a.timestamp);
  }, [records]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    const sanitizedValue = name === 'orderNumberSuffix' ? value.replace(/\D/g, '') : value;
    setMemo((prev) => ({ ...prev, [name]: sanitizedValue }));
  };

  const handleItemChange = (itemId, field, value) => {
    setMemo((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId ? { ...item, [field]: value } : item
      ),
    }));
  };

  const handleAddItem = () => {
    setMemo((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: nextId,
          description: '',
          category: '',
          size: '',
          quantity: '',
          unitPrice: '',
        },
      ],
    }));
    setNextId(nextId + 1);
  };

  const handleRemoveItem = (itemId) => {
    const itemIndex = memo.items.findIndex((item) => item.id === itemId);
    const productName = itemIndex >= 0 ? `Product ${itemIndex + 1}` : 'this product';
    const shouldRemove = window.confirm(`Are you sure you want to remove ${productName}?`);

    if (!shouldRemove) return;

    setMemo((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== itemId),
    }));
  };

  const handleCreate = () => {
    setIsCreated(true);
  };

  const handleEdit = () => {
    setIsCreated(false);
  };

  const handleNewInvoice = () => {
    setMemo(createBlankMemo());
    setNextId(2);
    setIsCreated(false);
    setShowRecords(false);
    setSaveStatus('');
    setRecordsStatus('');
    setDownloadAfterPreview(false);
  };

  const handleDownload = async () => {
    if (!memoRef.current) return;

    const invoiceElement = memoRef.current;
    invoiceElement.classList.add('is-exporting');

    try {
      await new Promise((resolve) => requestAnimationFrame(resolve));

      const canvas = await html2canvas(invoiceElement, {
        scale: 1.35,
        useCORS: true,
        backgroundColor: '#ffffff',
        windowWidth: 1100,
        windowHeight: invoiceElement.scrollHeight,
      });

      for (const quality of PDF_QUALITY_STEPS) {
        const imgData = canvas.toDataURL('image/jpeg', quality);
        const pdf = new jsPDF({
          orientation: 'p',
          unit: 'mm',
          format: 'a4',
          compress: true,
        });
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const fitRatio = Math.min(pageWidth / canvas.width, pageHeight / canvas.height);
        const imageWidth = canvas.width * fitRatio;
        const imageHeight = canvas.height * fitRatio;
        const xPosition = (pageWidth - imageWidth) / 2;
        const yPosition = (pageHeight - imageHeight) / 2;

        pdf.addImage(imgData, 'JPEG', xPosition, yPosition, imageWidth, imageHeight, undefined, 'FAST');

        const pdfBlob = pdf.output('blob');
        const isLastQuality = quality === PDF_QUALITY_STEPS[PDF_QUALITY_STEPS.length - 1];

        if (pdfBlob.size <= PDF_MAX_SIZE_BYTES || isLastQuality) {
          pdf.save(`${memo.invoiceNumber || 'ZillGen_Invoice'}.pdf`);
          break;
        }
      }
    } finally {
      invoiceElement.classList.remove('is-exporting');
    }
  };

  const buildInvoiceData = () => ({
    ...memo,
    orderNumber,
    vatPercent: Number(memo.vatPercent || 0),
    discount: Number(memo.discount || 0),
    deliveryCharge,
    items: memo.items.map((item) => {
      const quantity = Number(item.quantity || 0);
      const unitPrice = Number(item.unitPrice || 0);

      return {
        ...item,
        quantity,
        unitPrice,
        amount: quantity * unitPrice,
      };
    }),
    subtotal,
    vatAmount,
    discountAmount,
    total,
  });

  const fetchRecords = async () => {
    setIsLoadingRecords(true);
    setRecordsStatus('');

    try {
      const response = await fetch(`${API_BASE_URL}/invoices`);

      if (!response.ok) {
        throw new Error('Could not load saved invoices');
      }

      const data = await response.json();
      setRecords(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error(error);
      setRecordsStatus('Could not load records. Make sure backend server is running.');
    } finally {
      setIsLoadingRecords(false);
    }
  };

  const handleSave = async () => {
    if (isSaving) return;

    try {
      setIsSaving(true);
      setSaveStatus('Saving invoice to MongoDB...');
      const invoiceData = buildInvoiceData();

      const response = await fetch(`${API_BASE_URL}/invoices`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(invoiceData),
      });

      if (!response.ok) {
        throw new Error('Could not save invoice');
      }

      const savedResult = await response.json();
      const savedRecord = {
        ...invoiceData,
        _id: savedResult.insertedId,
        createdAt: new Date().toISOString(),
      };

      setRecords((prev) => [savedRecord, ...prev]);
      setSaveStatus('Invoice saved. Downloading PDF...');
      await handleDownload();
      setSaveStatus('Invoice saved to records and PDF downloaded.');

      if (showRecords) {
        await fetchRecords();
      }
    } catch (error) {
      console.error(error);
      setSaveStatus('Save failed. Make sure backend server is running.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleOpenRecords = async () => {
    setShowRecords(true);
    await fetchRecords();
  };

  const handleBackToMain = () => {
    setShowRecords(false);
    setRecordsStatus('');
  };

  const handlePreviewRecord = (record, shouldDownload = false) => {
    const recordMemo = createMemoFromRecord(record);
    const maxItemId = recordMemo.items.reduce((maxId, item) => Math.max(maxId, Number(item.id) || 0), 0);

    setMemo(recordMemo);
    setNextId(maxItemId + 1);
    setIsCreated(true);
    setSaveStatus(
      shouldDownload
        ? `Downloading saved invoice ${record.invoiceNumber || ''}.`
        : `Previewing saved invoice ${record.invoiceNumber || ''}.`
    );
    setDownloadAfterPreview(shouldDownload);
    setShowRecords(false);
  };

  const handleDownloadRecord = (record) => {
    handlePreviewRecord(record, true);
  };

  const handleDeleteRecord = async (record) => {
    const recordId = getRecordId(record);

    if (!recordId) {
      setRecordsStatus('Could not delete this invoice because the record ID is missing.');
      return;
    }

    const shouldDelete = window.confirm(`Delete invoice ${record.invoiceNumber || recordId}?`);
    if (!shouldDelete) return;

    try {
      setRecordsStatus('Deleting invoice...');

      const response = await fetch(`${API_BASE_URL}/invoices/${encodeURIComponent(recordId)}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error('Could not delete invoice');
      }

      setRecords((prev) => prev.filter((item) => getRecordId(item) !== recordId));
      setRecordsStatus('Invoice deleted.');
    } catch (error) {
      console.error(error);
      setRecordsStatus('Delete failed. Make sure backend server is running.');
    }
  };

  useEffect(() => {
    if (!downloadAfterPreview || showRecords || !isCreated || !memoRef.current) return undefined;

    let isActive = true;

    const downloadRecord = async () => {
      try {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        await handleDownload();

        if (isActive) {
          setSaveStatus(`Downloaded saved invoice ${memo.invoiceNumber || ''}.`);
          setDownloadAfterPreview(false);
        }
      } catch (error) {
        console.error(error);

        if (isActive) {
          setSaveStatus('Download failed.');
          setDownloadAfterPreview(false);
        }
      }
    };

    downloadRecord();

    return () => {
      isActive = false;
    };
  }, [downloadAfterPreview, showRecords, isCreated, memo.invoiceNumber]);

  if (showRecords) {
    return (
      <div className="records-page">
        <section className="records-panel records-page-panel">
          <div className="records-topbar">
            <div>
              <h2>Saved Invoice Records</h2>
              <p>{records.length} saved invoice{records.length === 1 ? '' : 's'} found</p>
            </div>
            <div className="records-toolbar">
              <button type="button" onClick={handleBackToMain} className="secondary small-button">
                Back
              </button>
              <button type="button" onClick={fetchRecords} className="secondary small-button">
                Refresh
              </button>
            </div>
          </div>

          {recordsStatus && <p className="records-status">{recordsStatus}</p>}
          {isLoadingRecords && <p className="records-status">Loading records...</p>}

          {!isLoadingRecords && recordsByMonth.length === 0 && !recordsStatus && (
            <p className="empty-records">No saved invoice found yet.</p>
          )}

          {!isLoadingRecords &&
            recordsByMonth.map((monthGroup) => (
              <div key={monthGroup.key} className="month-section">
                <div className="month-header">
                  <h3>{monthGroup.label}</h3>
                  <span>{monthGroup.invoices.length} invoice{monthGroup.invoices.length === 1 ? '' : 's'}</span>
                </div>

                <div className="records-grid">
                  {monthGroup.invoices.map((record) => (
                    <article key={getRecordId(record) || record.invoiceNumber} className="record-card">
                      <div className="record-card-head">
                        <strong>{record.invoiceNumber}</strong>
                        <span>BDT {formatCurrency(record.total)}</span>
                      </div>
                      <p>{record.customerName || 'Unnamed customer'}</p>
                      <div className="record-meta">
                        <span>Order: {record.orderNumber || '-'}</span>
                        <span>Invoice date: {formatDate(record.invoiceDate)}</span>
                        <span>Saved: {formatDate(record.createdAt)}</span>
                      </div>
                      <div className="record-actions">
                        <button type="button" onClick={() => handlePreviewRecord(record)} className="preview-button">
                          Preview
                        </button>
                        <button type="button" onClick={() => handleDownloadRecord(record)} className="download">
                          Download
                        </button>
                        <button type="button" onClick={() => handleDeleteRecord(record)} className="danger-button">
                          Delete
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            ))}
        </section>
      </div>
    );
  }

  return (
    <div className="app-container">
      <div className="form-panel">
        <h1>ZillGen Invoice</h1>

        <label>
          Customer Name
          <input
            name="customerName"
            value={memo.customerName}
            onChange={handleChange}
            disabled={isCreated}
            placeholder="Enter customer name"
          />
        </label>

        <label>
          Customer Address
          <textarea
            name="customerAddress"
            value={memo.customerAddress}
            onChange={handleChange}
            disabled={isCreated}
            placeholder="Enter customer address"
          />
        </label>

        <label>
          Invoice No *
          <input
            name="invoiceNumber"
            value={memo.invoiceNumber}
            disabled={true}
            placeholder="Auto-generated"
          />
        </label>

        <label>
          Invoice Date
          <input
            type="date"
            name="invoiceDate"
            value={memo.invoiceDate}
            onChange={handleChange}
            disabled={isCreated}
          />
        </label>

        <label>
          Reference
          <input
            name="reference"
            value={memo.reference}
            onChange={handleChange}
            disabled={isCreated}
            placeholder="Enter reference"
          />
        </label>

        <label>
          VAT (%)
          <input
            type="number"
            name="vatPercent"
            value={memo.vatPercent}
            onChange={handleChange}
            disabled={isCreated}
            placeholder="0"
            min="0"
            step="0.01"
          />
        </label>

        <label>
          Discount (BDT)
          <input
            type="number"
            name="discount"
            value={memo.discount}
            onChange={handleChange}
            disabled={isCreated}
            placeholder="0"
            min="0"
            step="0.01"
          />
        </label>

        <label>
          Delivery Charge (BDT)
          <input
            type="number"
            name="deliveryCharge"
            value={memo.deliveryCharge}
            onChange={handleChange}
            disabled={isCreated}
            placeholder="0"
            min="0"
            step="0.01"
          />
        </label>

        <label>
          Authorized Signature Name
          <input
            name="signatureName"
            value={memo.signatureName}
            onChange={handleChange}
            disabled={isCreated}
            placeholder="Enter authorized signatory"
            className="signature-input"
          />
        </label>

        <label>
          Order Number *
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input
              type="text"
              value="ZG-ORD-2026"
              disabled={true}
              style={{ width: '170px', background: '#f3f4f6', borderColor: '#d1d5db' }}
            />
            <input
              type="text"
              name="orderNumberSuffix"
              value={memo.orderNumberSuffix}
              onChange={handleChange}
              disabled={isCreated}
              placeholder="0001"
              maxLength={4}
              style={{ width: '80px' }}
            />
          </div>
        </label>

        <label>
          Payment Due Date
          <input
            type="date"
            name="paymentDueDate"
            value={memo.paymentDueDate}
            onChange={handleChange}
            disabled={isCreated}
          />
        </label>

        <div className="items-section">
          <div className="items-header">
            <h3>Products / Services</h3>
            {!isCreated && (
              <button type="button" onClick={handleAddItem} className="add-item-btn">
                + Add Product
              </button>
            )}
          </div>

          {memo.items.map((item, index) => (
            <div key={item.id} className="item-block">
              <div className="item-header">
                <h4>Product {index + 1}</h4>
                {!isCreated && memo.items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(item.id)}
                    className="remove-item-btn"
                  >
                    Remove
                  </button>
                )}
              </div>

              <label>
                Item Name
                <textarea
                  value={item.description}
                  onChange={(e) => handleItemChange(item.id, 'description', e.target.value)}
                  disabled={isCreated}
                  placeholder="Example: T-shirt"
                />
              </label>

              <label>
                Category
                <input
                  value={item.category}
                  onChange={(e) => handleItemChange(item.id, 'category', e.target.value)}
                  disabled={isCreated}
                  placeholder="Enter category"
                />
              </label>

              <label>
                Size
                <select
                  value={item.size}
                  onChange={(e) => handleItemChange(item.id, 'size', e.target.value)}
                  disabled={isCreated}
                >
                  <option value="">Select size</option>
                  <option value="S">S</option>
                  <option value="M">M</option>
                  <option value="L">L</option>
                  <option value="XL">XL</option>
                  <option value="2XL">2XL</option>
                  <option value="3XL">3XL</option>
                </select>
              </label>

              <label>
                Quantity
                <input
                  type="number"
                  value={item.quantity}
                  onChange={(e) => handleItemChange(item.id, 'quantity', e.target.value)}
                  disabled={isCreated}
                  placeholder="Enter quantity"
                />
              </label>

              <label>
                Unit Price
                <input
                  type="number"
                  value={item.unitPrice}
                  onChange={(e) => handleItemChange(item.id, 'unitPrice', e.target.value)}
                  disabled={isCreated}
                  placeholder="Enter unit price"
                />
              </label>
            </div>
          ))}
        </div>

        <div className="button-row">
          {isCreated ? (
            <>
              <button type="button" onClick={handleEdit} className="secondary">
                Edit
              </button>
              <button type="button" onClick={handleSave} className="secondary" disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save'}
              </button>
              <button type="button" onClick={handleNewInvoice} className="primary">
                New Invoice
              </button>
            </>
          ) : (
            <button type="button" onClick={handleCreate} className="primary">
              Create
            </button>
          )}
          <button type="button" onClick={handleOpenRecords} className="record">
            Record
          </button>
        </div>
        {saveStatus && <p className="save-status">{saveStatus}</p>}
      </div>

      <div className="preview-panel">
        <div className="invoice-card" ref={memoRef}>
          <div className="watermark-overlay">
            <img src={logoImage} alt="Watermark logo" />
          </div>
          <div className="invoice-header">
            <div className="invoice-logo-row">
              <img className="invoice-logo" src={logoImage} alt="ZillGen logo" />
              <div>
                <h1>ZillGen</h1>
                <p className="invoice-tagline">Stand out today. Define tomorrow.</p>
              </div>
            </div>
          </div>

          <div className="company-details">
            <div className="company-left">
              <p>Address: Mirpur 6, Dhaka 1216</p>
              <p>Whatsapp: 01314047187</p>
              <p>Call: +8801314047187</p>
              <p>Mail: zillgenbd@gmail.com</p>
              <p style={{ fontWeight: 700 }}>www.zillgen.bd</p>
            </div>
            <div className="invoice-info">
              <div>
                <span>Invoice No.</span>
                <strong>{memo.invoiceNumber || 'INV-2024-0001'}</strong>
              </div>
              <div>
                <span>Order No.</span>
                <strong>{orderNumber}</strong>
              </div>
              <div>
                <span>Invoice Date</span>
                <strong>{memo.invoiceDate ? formatDate(memo.invoiceDate) : '21 May 2024'}</strong>
              </div>
              <div>
                <span>Payment Due Date</span>
                <strong>{memo.paymentDueDate ? formatDate(memo.paymentDueDate) : 'Not set'}</strong>
              </div>
              <div>
                <span>Reference</span>
                <strong>{memo.reference || 'PO-2024-0156'}</strong>
              </div>
            </div>
          </div>

          <div className="bill-section">
            <div>
              <p className="section-label">BILL TO</p>
              <p className="bill-name">{memo.customerName || 'Client Name'}</p>
              <p>{memo.customerAddress || '456 Business Avenue, Mumbai, Maharashtra 400001, India'}</p>
            </div>
          </div>

          <div className="invoice-table">
            <div className="table-row table-header">
              <span>#</span>
              <span>Description</span>
              <span>Size</span>
              <span>Category</span>
              <span>Qty</span>
              <span>Unit Price</span>
              <span>Amount (BDT)</span>
            </div>
            {memo.items.map((item, index) => {
              const itemAmount = Number(item.quantity || 0) * Number(item.unitPrice || 0);
              return (
                <div key={item.id} className="table-row table-body">
                  <span>{index + 1}</span>
                  <span>{item.description || 'Product / Service Description'}</span>
                  <span>{item.size || '—'}</span>
                  <span>{item.category || 'General'}</span>
                  <span>{item.quantity || '—'}</span>
                  <span>{item.unitPrice ? Number(item.unitPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}</span>
                  <span>{itemAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>
              );
            })}
          </div>

          <div className="totals-block">
            <div className="totals-row">
              <span>Subtotal</span>
              <strong>BDT {subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
            </div>
            <div className="totals-row">
              <span>VAT ({memo.vatPercent || 0}%)</span>
              <strong>BDT {vatAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
            </div>
            <div className="totals-row">
              <span>Discount</span>
              <strong>- BDT {discountAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
            </div>
            <div className="totals-row">
              <span>Delivery Charge</span>
              <strong>BDT {deliveryCharge.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
            </div>
            <div className="totals-row totals-total">
              <span>Total (BDT)</span>
              <strong>BDT {total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
            </div>
          </div>

          <div className="footer-section">
            <div className="amount-words">
              <p className="section-label">AMOUNT IN WORDS</p>
              <p>Amount in words will be displayed here</p>
            </div>
            <div className="signature-box">
              <p className="signature-name">{memo.signatureName || 'Name'}</p>
              <p className="signature-label">Authorized Signature</p>
            </div>
          </div>

          <div className="bottom-section">
            <div className="terms-block">
              <p className="section-label">TERMS & CONDITIONS</p>
              <p>Payment is due within 14 days from the invoice date.</p>
            </div>
            <div className="payment-block">
              <p className="section-label">PAYMENT DETAILS</p>
              <div className="payment-grid">
                <div className="payment-pill">
                  <span>BKash</span>
                  <strong>01869974728</strong>
                </div>
                <div className="payment-pill">
                  <span>Rocket</span>
                  <strong>01869974728</strong>
                </div>
                <div className="payment-pill">
                  <span>Nagad</span>
                  <strong>01869974728</strong>
                </div>
                <div className="payment-pill">
                  <span>EBL</span>
                  <strong>1071260045908</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}

export default App;
