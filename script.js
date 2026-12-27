// ==========================================
// ÉTAT GLOBAL
// ==========================================
let categoriesData = [];
let cart = [];
let activeCategory = null;

// ==========================================
// INITIALISATION
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
    fetchLoyverseData();
    updateCartUI();
});

// ==========================================
// RÉCUPÉRATION DES DONNÉES LOYVERSE
// ==========================================
async function fetchLoyverseData() {
    try {
        const headers = {
            'Authorization': `Bearer ${LOYVERSE_API_TOKEN}`,
            'Accept': 'application/json'
        };

        // 1. Articles
        const itemsRes = await fetch('https://api.loyverse.com/v1.0/items', { headers });
        if (!itemsRes.ok) throw new Error(`Loyverse items API error: ${itemsRes.status}`);
        const itemsData = await itemsRes.json();

        // 2. Catégories
        const catRes = await fetch('https://api.loyverse.com/v1.0/categories', { headers });
        const catData = catRes.ok ? await catRes.json() : { categories: [] };

        // 3. Stock
        const invRes = await fetch('https://api.loyverse.com/v1.0/inventory', { headers });
        const invData = invRes.ok ? await invRes.json() : { inventory_levels: [] };

        // Map stock par variant_id
        const stockMap = {};
        (invData.inventory_levels || []).forEach(level => {
            stockMap[level.variant_id] = level.in_stock;
        });

        // Map catégories
        const categoryMap = {};
        (catData.categories || []).forEach(cat => {
            categoryMap[cat.id] = cat.name;
        });

        const items = itemsData.items || [];

        if (items.length === 0) {
            categoriesData = [{
                id: "empty",
                name: "Aucun article disponible",
                type: "fixed_unit",
                items: []
            }];
        } else {
            const grouped = {};

            items.forEach(item => {
                if (item.deleted_at) return;

                const catId = item.category_id || "uncategorized";
                const catName = categoryMap[catId] || "Autres";

                if (!grouped[catId]) {
                    grouped[catId] = {
                        id: catId,
                        name: catName,
                        type: item.sold_by_weight ? "weight" : "fixed_unit",
                        items: []
                    };
                }

                const variants = item.variants || [];
                variants.forEach(variant => {
                    const stock = stockMap[variant.variant_id] || 0;
                    const price = variant.default_price || 0;

                    grouped[catId].items.push({
                        id: variant.variant_id,
                        name: item.item_name + (variants.length > 1 ? ` - ${variant.option1_value || ''}` : ''),
                        desc: item.description || "Délicieuse spécialité marocaine.",
                        basePrice: price,
                        baseUnit: item.sold_by_weight ? "kg" : "pièce",
                        inStock: stock > 0,
                        stock: stock,
                        img: item.image_url || "https://images.unsplash.com/photo-1558961363-fa8fdf82db35?auto=format&fit=crop&q=80&w=600"
                    });
                });
            });

            categoriesData = Object.values(grouped).filter(cat => cat.items.length > 0);
        }

        if (categoriesData.length > 0) {
            activeCategory = categoriesData[0].id;
            renderCategoryTabs();
            renderProducts(activeCategory);
        }

    } catch (error) {
        console.error("Erreur Loyverse API:", error);
        categoriesData = [{
            id: "error",
            name: "Erreur de chargement",
            type: "fixed_unit",
            items: []
        }];
        renderCategoryTabs();
        renderProducts("error");
    }
}

// ==========================================
// CATÉGORIES
// ==========================================
function renderCategoryTabs() {
    const tabsContainer = document.getElementById('categoryTabs');
    if (!tabsContainer) return;

    tabsContainer.innerHTML = categoriesData.map(cat => `
        <div class="cat-slider-card ${cat.id === activeCategory ? 'active' : ''}" onclick="switchCategory('${cat.id}')">
            <span>${cat.name}</span>
        </div>
    `).join('');
}

function switchCategory(catId) {
    activeCategory = catId;
    renderCategoryTabs();
    renderProducts(activeCategory);
}

// ==========================================
// PRODUITS
// ==========================================
function renderProducts(catId) {
    const category = categoriesData.find(c => c.id === catId);
    const grid = document.getElementById('productsGrid');
    if (!category || !grid) return;

    if (category.items.length === 0) {
        grid.innerHTML = `<div style="color: var(--text-muted); padding: 2rem; text-align: center; width: 100%;">Aucun produit disponible dans cette catégorie.</div>`;
        return;
    }

    grid.innerHTML = category.items.map(product => {
        const isWeight = category.type === 'weight';

        return `
            <div class="product-card ${!product.inStock ? 'is-sold-out' : ''}">
                <img src="${product.img}" alt="${product.name}" class="product-img" onerror="this.src='https://images.unsplash.com/photo-1558961363-fa8fdf82db35?auto=format&fit=crop&q=80&w=600'">
                <div class="product-info">
                    <h3 class="product-title">${product.name}</h3>
                    <p class="product-desc">${product.desc}</p>
                    <div class="price-indicator">
                        Prix : <strong>${product.basePrice} DH</strong> ${isWeight ? 'par kg' : 'par ' + product.baseUnit}
                    </div>
                    
                    <div class="calc-box" style="${!product.inStock ? 'opacity: 0.5; pointer-events: none;' : ''}">
                        <span class="calc-label">${isWeight ? 'Quantité souhaitée :' : 'Nombre souhaité :'}</span>
                        <div class="calc-inputs">
                            <input type="number" id="qty-${product.id}" value="1" min="1" step="1" oninput="calculatePrice('${product.id}', ${product.basePrice}, '${product.baseUnit}', '${category.type}')">
                            
                            ${isWeight ? 
                                `<select id="unit-${product.id}" onchange="calculatePrice('${product.id}',${product.basePrice}, '${product.baseUnit}', '${category.type}')">
                                    <option value="g" selected>g</option>
                                    <option value="kg">kg</option>
                                </select>` : 
                                `<span style="color: var(--gold-light); font-weight: 600; padding: 0.4rem; font-size: 0.85rem;">${product.baseUnit}(s)</span>`
                            }
                        </div>
                        <div class="conversion-result">
                            <span>Total Estimé :</span>
                            <span class="calculated-price" id="calc-price-${product.id}">--</span>
                        </div>
                    </div>

                    <button class="add-to-cart-btn ${!product.inStock ? 'sold-out-btn' : ''}" 
                        onclick="${product.inStock ? `addToCart('${product.id}', '${product.name}', ${product.basePrice}, '${product.baseUnit}', '${category.type}')` : 'return false;'}"
                        ${!product.inStock ? 'disabled' : ''}>
                        ${product.inStock ? '<i class="fa-solid fa-bag-shopping"></i> Ajouter au Panier' : '<i class="fa-solid fa-ban"></i> Épuisé'}
                    </button>
                </div>
            </div>
        `;
    }).join('');

    category.items.forEach(product => {
        if (product.inStock) {
            calculatePrice(product.id, product.basePrice, product.baseUnit, category.type);
        }
    });
}

// ==========================================
// CALCUL DU PRIX
// ==========================================
function calculatePrice(productId, basePrice, baseUnit, type) {
    const qtyInput = document.getElementById(`qty-${productId}`);
    const priceDisplay = document.getElementById(`calc-price-${productId}`);
    
    if (!qtyInput || !priceDisplay) return;

    let amount = parseFloat(qtyInput.value) || 0;
    let finalPrice = 0;

    if (type === 'fixed_unit') {
        finalPrice = amount * basePrice;
    } else {
        const unitSelect = document.getElementById(`unit-${productId}`);
        let unit = unitSelect ? unitSelect.value : 'g';
        if (unit === 'g') finalPrice = (amount / 1000) * basePrice;
        else if (unit === 'kg') finalPrice = amount * basePrice;
    }

    priceDisplay.textContent = `${Math.round(finalPrice)} DH`;
}

// ==========================================
// PANIER
// ==========================================
function addToCart(productId, productName, basePrice, baseUnit, type) {
    const qtyInput = document.getElementById(`qty-${productId}`);
    let amount = parseFloat(qtyInput.value);

    if (!amount || amount <= 0) {
        alert('Veuillez entrer une quantité valide.');
        return;
    }

    let calculatedPrice = 0;
    let quantityText = '';

    if (type === 'fixed_unit') {
        calculatedPrice = amount * basePrice;
        quantityText = `${amount} ${baseUnit}(s)`;
    } else {
        const unitSelect = document.getElementById(`unit-${productId}`);
        let unit = unitSelect ? unitSelect.value : 'g';
        if (unit === 'g') calculatedPrice = (amount / 1000) * basePrice;
        else if (unit === 'kg') calculatedPrice = amount * basePrice;
        quantityText = `${amount}${unit}`;
    }

    const cartItem = {
        id: `${productId}-${Date.now()}`,
        name: productName,
        quantityText: quantityText,
        price: Math.round(calculatedPrice)
    };

    cart.push(cartItem);
    updateCartUI();
    showToast();
}

function updateCartUI() {
    const badge = document.getElementById('cartBadge');
    const itemsList = document.getElementById('cartItemsList');
    const totalPriceEl = document.getElementById('cartTotalPrice');

    if (!badge || !itemsList || !totalPriceEl) return;

    badge.textContent = cart.length;

    if (cart.length === 0) {
        itemsList.innerHTML = `<div class="empty-cart-msg">Votre panier est vide.<br>Sélectionnez vos douceurs depuis le menu.</div>`;
        totalPriceEl.textContent = `0 DH`;
        return;
    }

    let total = 0;
    itemsList.innerHTML = cart.map(item => {
        total += item.price;
        return `
            <div class="cart-item-card">
                <div class="cart-item-info">
                    <h4>${item.name}</h4>
                    <p>Quantité : ${item.quantityText}</p>
                </div>
                <div class="cart-item-right">
                    <span class="cart-item-price">${item.price} DH</span>
                    <button class="remove-item" onclick="removeFromCart('${item.id}')"><i class="fa-solid fa-trash"></i></button>
                </div>
            </div>
        `;
    }).join('');

    totalPriceEl.textContent = `${total} DH`;
}

function removeFromCart(itemId) {
    cart = cart.filter(item => item.id !== itemId);
    updateCartUI();
}

function toggleCartDrawer() {
    document.getElementById('cartDrawer').classList.toggle('active');
    document.getElementById('cartOverlay').classList.toggle('active');
}

function showToast() {
    const toast = document.getElementById('toastNotification');
    if (!toast) return;
    toast.classList.add('show');
    setTimeout(() => {
        toast.classList.remove('show');
    }, 2000);
}

// ==========================================
// WHATSAPP
// ==========================================
function openConfirmModal() {
    if (cart.length === 0) {
        alert('Votre panier est vide.');
        return;
    }
    document.getElementById('confirmModal').classList.add('active');
}

function closeConfirmModal() {
    document.getElementById('confirmModal').classList.remove('active');
}

function proceedToWhatsApp() {
    closeConfirmModal();
    toggleCartDrawer();

    let total = cart.reduce((sum, item) => sum + item.price, 0);
    
    let message = "Salam 3alaykoum, je souhaite valider ma commande de Halawiyat El Beldi :\n\n";
    cart.forEach((item, index) => {
        message += `${index + 1}. *${item.name}* - Qte: ${item.quantityText} (${item.price} DH)\n`;
    });
    message += `\n*Total Estimé :* *${total} DH*\n\nVeuillez me confirmer la disponibilité et les modalités de livraison.`;

    const encodedMessage = encodeURIComponent(message);
    const whatsappUrl = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodedMessage}`;

    // Fix mobile: essayer window.open, fallback vers location.href
    try {
        const newWindow = window.open(whatsappUrl, '_blank');
        if (!newWindow || newWindow.closed || typeof newWindow.closed === 'undefined') {
            window.location.href = whatsappUrl;
        }
    } catch (e) {
        window.location.href = whatsappUrl;
    }
}

// ==========================================
// HEADER SCROLL
// ==========================================
let lastScrollTop = 0;
const header = document.getElementById('mainHeader');

if (header) {
    window.addEventListener('scroll', () => {
        let scrollTop = window.pageYOffset || document.documentElement.scrollTop;
        if (scrollTop > lastScrollTop && scrollTop > 100) {
            header.classList.add('header-hidden');
        } else {
            header.classList.remove('header-hidden');
        }
        lastScrollTop = scrollTop <= 0 ? 0 : scrollTop;
    });
}
