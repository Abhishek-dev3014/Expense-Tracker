"""Domain vocabulary for short notes. These are features, never output labels.

A term can belong to several related concepts. Fit the concept vocabulary and
classifier on the training partition only. Unknown words are left to the word
and character branches. The input here has already passed through clean_text.
"""

from collections import defaultdict

# Use whole tokens (or multiword phrases joined by underscores). Prefer
# concrete nouns to generic payment language, account names or suffix matches.
GROUPS = {
    "meals": """
        food meal dining dine restaurant eatery dhaba cafe cafeteria canteen mess lunch brunch
        dinner breakfast snacks snack takeaway takeout cuisine bakery bistro buffet catering भोजनालय
        खाया खाई खाये खाए नाशता खायी khaya khayi khaye khaaya khaayi khane bhoj swiggy zomato eats
        foodpanda eatclub eatfit box8 faasos behrouz freshmenu burgerking mcdonalds mcdonald kfc
        subway dominos domino pizzahut haldiram haldirams saravana barbeque barbecue bbq kitchenette
        dabba dabba_service eatsure burger_king taco_bell wendys starbucks pizza_hut dunkin
        dunkin_donuts dunkin_doughnuts hard_rock china_town corner_house cream_stone baskin_robbins
        dominoes chaipoint tea_point coffee_house restaurant_bill cloud_kitchen मिठाईवाला
        wok darshini bhojanalaya bhojnalaya bhojanalay bhojanam rasoi mess_hall
        annapoorna_bhavan dosa_house curry_point dining_hall lunch_home udupi_bhavan
    """,
    "prepared": """
        pizza burger sandwich wrap shawarma rolls pasta noodles ramen biryani kebab kabab tikka dosa
        idli vada pav poha puri chaat kachori chole bhature kulche golgappe momos samosa paratha
        roti thali jalebi sweets fries patties dessert cake pastry pastries icecream ice_cream kulfi
        laddoo laddu bhel pakora pakoda maggi omelette water_poori chowmein uttapam upma pulao
        bhelpuri sambar पाव पूरी भेल हलवाई पोहा पोहे लड्डू पकौडे वडा भटूरे नूडल्स रोटी dhaba chicken
        curry fish fried tacos taco frankie waffle donut donuts doughnuts burrito kebabs bao
        fritters cheesecake pancake brownie manchurian roll misal bonda biryani_bowl vada_pav
        पावभाजी मटन रसगुल्ले पानीपूरी सांभर
    """,
    "drinks": """
        coffee tea espresso cappuccino latte mocha frappe juice shake soda smoothie lassi cold_drink
        beverages beverage starbucks barista ccd chaayos tea_sutta coke pepsi limbu nimbu tapri
        गन्ने शरबत लस्सी ठंडाई
    """,
    "produce": """
        fruit fruits vegetable vegetables fresh produce apples bananas mango mangoes orange oranges
        banana apple_fruit guava watermelon grapes papaya pomegranate berries coconut tomatoes
        onions cucumber potatoes peas spinach beans cauliflower broccoli carrots carrot cabbage
        coriander greens garlic ginger chilli chilies chillies lemon bhindi gobhi gobi gajar mirchi
        mirch pudina मिर्च हरी गोभी पत्ता भिंडी मेथी गाजर खीरा नींबू अमरूद आम fruit_market
        fresh_fruit phal phool vegetable_market seasonal_fruit organic veggies cucumbers pineapple
        शिमला नारियल अंगूर
    """,
    "pantry": """
        grocery groceries grocer supermarket hypermarket provision provisions ration wholesale
        pantry grains grain cereals cereal pulses flour wheat spices masala atta rice lentils dal
        moong rajma besan sooji suji oats oatmeal sugar salt jaggery mustard cooking_oil sunflower
        refined dry_fruits almonds cashews walnuts nuts detergent soap toiletries household_supplies
        baking_powder गरम अनाज coriander मेवे काजू बाजरा हल्दी चना मसाला सूखे mirch haldi kaju anaj
        saaman_grocery blinkit instamart bigbasket big_basket zepto dmart d_mart jiomart
        reliance_fresh mart grofers dunzo किसान मंडी mandi sabzimandi bazaar bigbazaar big_bazaar
        online_groceries reliance_smart poultry organic wheat_flour poha_rice canola edible_oil
        soyabean dryfruit dryfruit_shop lentil instant_noodles
    """,
    "dairy": """
        milk curd yoghurt yogurt butter ghee paneer cheese eggs egg dairy bread amul buttermilk
        cream_milk poultry meat chicken_breast fish_market chicken_market अंडों छाछ chhachh
    """,
    "rides": """
        fare taxi cab auto commute metro bus buses rickshaw autorikshaw ride rideshare commuter
        carpool transit shuttle suburban tram e_rickshaw local_train uber ola rapido lyft meru
        blusmart namma_yatri namma dmrc bmtc tsrtc redbus best_bus dtc bmrcl tempo टेंपो टेम्पो
        रिक्शावाला सफर_auto टोकन commuting transport transportation autos metrocard metropass
        metro_pass bus_pass bus_stop rapido_bike shared_auto auto_rickshaw rickshaw_pull
        cycle_rickshaw ferry shuttles बसपास टैम्पो
    """,
    "motoring": """
        car vehicle motor bike scooter van truck motorcycle motorbike cycle bicycle petrol diesel
        fuel gasoline cng ev refuel charging fastag toll parking valet garage mechanic engine tyre
        tyres tire tires puncture tyre_pressure pump bpcl hpcl iocl indian_oil shell chevron exxon
        exxonmobil gas_station fuel_station lubricants टायर bike_service
    """,
    "intercity": """
        travel journey train railway sleeper express_train irctc pnr berth tatkal rajdhani vande
        shatabdi duronto tour tours tourist tourism holiday vacation trip_package visa passport
        getaway excursion yatra cruise trek trekking sightseeing makemytrip goibibo ixigo easemytrip
        cleartrip घूमना घूमने छुट्टी ghumne ghoomne trip expedia tripadvisor trivago travel_agent
        tourism_board railway_ticket yatra_com सरकारी_travel
    """,
    "aviation": """
        flight flights airline airlines airplane aeroplane airways airfare air_ticket boarding_pass
        air_india airport luggage baggage indigo akasa vistara airasia spicejet emirates airindia
        airport_lounge जहाज
    """,
    "lodging": """
        hotel motel resort lodge guesthouse homestay guest_house stay rooms accommodation airbnb oyo
        bookingcom hostel धर्मशाला ठहरना dharamshala lodging inn suites staycation agoda hotels
        villa taj_hotel hotel_room marriott holiday_inn novotel radisson hyatt itc_hotels lemon_tree
        hostelworld
    """,
    "marketplace": """
        marketplace retail shopping gifts gift present hamper decor cosmetics makeup amazon flipkart
        myntra meesho pepperfry ikea snapdeal nykaa ajio tatacliq miniso firstcry lenskart
        sunglasses wallet watch purse backpack handbag bag luggage_set toy toys stationery plants
        planters decorations vase umbrella suitcase suitcase_set सजावट गमले सजावटी सजाने sajawat
        gamle perfume fragrance cologne skincare makeup_kit toiletries jewellery jewelry luggage
        wallets bags shopping_mall decathlon gift_card flipkart_order gifts_online accessories
        शॉपिंग मॉल
    """,
    "furnishings": """
        furniture sofa table wardrobe shelves shelf chair desk cupboard bookshelf curtains curtain
        mattress pillow pillows bedsheet bedsheets bedding duvet blanket carpet rug cushion cushions
        bookshelves stool bench cabinet rack bed frame bean_bag bedspread mat couch clock पलंग
        बिस्तर palang bistar wallclock drapes blinds tablecloth flower_pot lamps lighting
        ceiling_fan desk_lamp floor_lamp switchboard wall_decor photo_frame
    """,
    "housewares": """
        kitchenware cookware utensil utensils saucepan pan bowl bowls plates plate spoon bottle
        crockery kettle thermos cooker bucket mug wall_clock curtain_rod lunch_box tawa kadai steel
        cutlery kitchen storage flask decor pots ceramic डिब्बा चम्मच कडाही बेलन डिब्बे गिलास kadhai
        chammach
    """,
    "garments": """
        clothes clothing apparel garment garments dress dresses saree sari shirt shirts tee tshirt
        t_shirt jeans denim trouser trousers pants sweater hoodie sweatshirt jacket coat raincoat
        blazer woollen woolen shorts kurta kurti kurta_pajama salwar dupatta suit lehenga frock
        blouse skirt leggings uniform topwear scarf cap socks tie belt fabric tailoring tailor
        stitched stitching stitch alteration boutique fashion lingerie myntra ajio max_fashion zara
        uniqlo hmfashion levis adidas pantaloons westside टोपी मफलर सूट पजामा फ्रॉक सिलवाया सिलवाई
        सिलवाये ऊनी silwaya fitting allen_solly peter_england louis_philippe raymond h_m winterwear
        tshirts pajamas kurta_set tracksuit salwar_shirt stoles innerwear linen blouse_stitching
        suit_piece
    """,
    "footwear": """
        footwear shoes shoe sneakers trainers boots loafers sandals slippers chappal heels bata nike
        puma skechers reebok crocs flip_flops
    """,
    "devices": """
        laptop tablet computer electronics electronic gadget gadgets smartphone phone mobile iphone
        ipad macbook desktop monitor display screen television tv printer gaming_pc projector camera
        lens smartwatch smart_watch pixel samsung oneplus apple_watch dell lenovo asus acer mac
        keyboard mouse ram_upgrade laptop_ram desktop_ram processor motherboard playstation_console
        croma reliance_digital
        vijay_sales hardware mobile_phone iphone_pro samsung_galaxy tablet_pc cameras kindle pc
        laptop_repair laptop_service dell_hp macbook_air macbook_pro lenovo_thinkpad gaming_console
    """,
    "accessories": """
        charger adapter charging_adapter headphones earphones earbuds airpods headset speakers
        speaker bluetooth microphone soundbar power_bank battery usb cable ssd hdd pen_drive
        memory_card hard_drive hard_disk storage_drive webcam electronics smartwatch router wireless
        keyboard gaming_mouse लैपटाप हेडसेट computer memory usbc mousepad cables harddisk
        card_reader jbl boat sony_headphones mouse_pad gaming_keyboard graphics_card flash_drive
    """,
    "connectivity": """
        recharge prepaid postpaid landline internet broadband wifi network telecom cellular
        mobile_data data_pack data_plan fiber fibre telephone hotspot topup top_up dth sim telecoms
        cable_tv airtel jio vodafone bsnl hathway tatasky tata_play act_fibernet verizon comcast
        xfinity spectrum नेट पैक डलवाया mobile_bill mobile_plan cellular_plan wifi_bill
        internet_plan fiber_optic mobile_prepaid telephone_bill post_paid airtel_digital dish_tv
        tataplay voip data
    """,
    "municipal": """
        power_bill electricity electric utility utilities water gas lpg piped cylinder cooking_gas
        refill meter sewer sewage trash garbage waste sanitation municipal municipality bescom tneb
        adani_power tata_power indane hp_gas bharat_gas निगम बिजलीघर building_tax property_tax
        property water_supply light light_bill power_supply generator meter_reading piped_gas
        municipal_tax garbage_collection जलकर
    """,
    "tenancy": """
        rent rental flat room housing accommodation tenancy tenant landlord landlady homeowner
        apartment house pg condo lease society residential dorm dormitory paying_guest roommate
        rental_deposit security_deposit hostel मालिक मालकिन किराएदार maalik malik malkin landowner
        building property rent_agreement house_rent room_rent apartment_rent housing_society
        housing_maintenance rental_agreement
    """,
    "clinical": """
        health healthcare medical hospital clinic doctor physician patient dentist dental dentistry
        optician optometrist optical orthodontist consultation prescription treatment surgery
        therapy therapist physiotherapy physiotherapist ambulance emergency opd pediatrician
        paediatrician paediatrics cardiologist dermatologist orthopaedic tooth eye_exam filling
        dental_care blood diagnostic diagnostics pathology lab laboratory xray mri scan blood_test
        ultrasound ecg checkup pain cough fever stomach सिरदर्द बुखार खून bukhar dard eye spectacles
        eyeglasses eye_care physio x_ray dental_clinic eye_clinic medical_test test_report lab_test
        pathlabs fortis max_hospital aiims bloodwork check_up radiology doctor_fees हेल्थ चेकअप
    """,
    "medication": """
        pharmacy pharmacist pharmacies chemist medicine medicines medication drug drugs pills tablet
        tablets antibiotics antibiotic syrup painkillers vaccine vaccines vaccination injection
        insulin vitamins vitamin supplements apollo netmeds pharmeasy practo 1mg tata1mg medplus cvs
        walgreens गोली इंजेक्शन पर्ची hospital parchi goli goliyan medical_store drugstore
        injections vitamin_supplements
    """,
    "fitness": """
        gym yoga workout fitness training_gym zumba pilates aerobics trainer cultfit
    """,
    "study": """
        education course courses school college tuition university academy coaching lessons tutor
        teacher class classes training workshop study studying admission semester textbook textbooks
        library notebooks learning exam exams examination entrance maths coursework certification
        scholarship classroom kindergarten preschool syllabus diploma udemy coursera unacademy byjus
        skillshare iit neet jee programming coding bootcamp विद्यार्थी शिक्षा दाखिला प्रवेश सेमेस्टर
        गणित पाठ सिखाने कॉपियां tayari taiyari seekhna kitabon pustak vidya educational tutoring
        math mathematics fees_school school_supplies school_books coaching_class coaching_centre
        entrance_exam online_class online_classes training_course byju khan_academy school_uniform
        छात्र स्कूलबस
    """,
    "media": """
        streaming video movie movies cinema ott tv_subscription music film films games game gaming
        xbox playstation steam spotify netflix hotstar jiohotstar jiocinema youtube prime_video zee5
        sonyliv disney hulu primevideo apple_music audible gaana mx_player disneyplus picture sitcom
        मनोरंजन theatre सीरीज amazon_prime appletv disney_hotstar online_streaming sony_liv zee
        disney_plus music_streaming playstation_plus google_play netflix_subscription हॉटस्टार
        क्रिकेट आईपीएल सीरियल
    """,
    "outings": """
        theatre theater concert festival amusement park_entry theme_park exhibition zoo museum
        cricket match show comedy stadium event pvr inox multiplex bookmyshow carnival fair bowling
        arcade karaoke nightclub dance मेले झूले मेला कार्यक्रम ipl cricket_match live_show
        standup_comedy circus performance opera play_zone dance_show match_pass water_park
        bowling_alley amusement_park theatre_play events fairground क्रिकेट मैच रंगमंच
    """,
    "grooming": """
        hair haircut barber barbershop trim trimming shave shaving beard salon parlour hairdresser
        saloon spa massage beautician waxing threading eyebrows facial manicure pedicure nails nail
        hairdo skincare henna shampoo grooming wax mehndi makeup_service beauty_parlour मेहंदी
        ब्यूटी katwai mehendi beauty_salon nai haircutting hair_salon styling hair_spa hair_colour
        makeup_artist hair_wash hair_cut beauty head_massage ब्यूटीपार्लर हेयर सैलुन शेविंग
    """,
    "animals": """
        pet pets dog dogs cat cats puppy puppies kitten kittens canine feline veterinary vet vets
        veterinarian animal animals aquarium litter leash kennel dogfood petcare paw pedigree
        whiskas rabbit bird parrot hamster fish_food fish_feed जानवर डॉग पशुओं मछलियों machhli
        janwar pup puppy_food vet_clinic animal_feed pet_grooming pet_supplies cat_food adoption
        pet_shop bird_feed dog_walk aquarium_fish pet_boarding पिल्लों कुतिया
    """,
    "coverage": """
        insurance insurer insured policy mediclaim term_plan assurance life_cover health_cover
        protection_plan actuarial lic bajaj_allianz lombard allianz max_life hdfc_life star_health
        icici_prudential acko digit_insurance policybazaar सुरक्षा बीमाकर्ता suraksha life_insurance
        health_insurance medical_cover life_policy health_plan motor_policy vehicle_policy
        insurance_policy lic_premium
    """,
    "trades": """
        electrician plumber plumbing carpenter carpentry locksmith handyman mechanic_home technician
        appliance ac hvac maintenance_service pest pest_control painting wiring pipe tap sink drain
        geyser refrigerator fridge washing_machine purifier urbancompany urbanclap water_tank
        home_repair मिस्त्री पंखा मोटर_ठीक मशीन टंकी रंगाई repair mistri karigar painter
        water_purifier repairs fixing renovation cleaning_service repair_work cockroach termite
        fumigation tiling floor_tile drain_pipe water_leak leak leakage lock door_lock lock_repair
        switchboard ceiling_fan home_maintenance घरेलू बाथरूम सर्विसिंग मोटर गीजर
    """,
    "housekeeping": """
        housekeeping maid laundry drycleaning dry_clean cleaning ironing dry_cleaning housekeeper
        cook gardener gardening_service sweeper cleaner nanny househelp domestic_help झाडू पोछा
        रसोइये नौकर प्रेस धुलाई साफ झाडू_पोछा rasoiya bai cleanup garden domestic cleaning_service
        deep_clean house_cleaning domestic_worker sweeping pressing dry_cleaners सेविका घरेलू
    """,
    "giving": """
        donate donated donation donations charity charitable relief fundraiser contribution
        contributions contributed nonprofit ngo orphanage foundation welfare philanthropy tithes
        offering alms crowdfunding unicef shelter temple mosque church mandir gurudwara langar flood
        humanitarian aid मंदिर गुरुद्वारा गुरुद्वारे लंगर गौशाला गरीबों ट्रस्ट सहायता भंडारा अनाथालय
        बाढ अनुदान gaushala gurudware seva relief_fund donation_drive charitable_trust charity_event
        humanitarian_aid ngo_fund मंदिर_donation
    """,
    "banking_tools": """
        banking atm debit credit forex cheque overdraft locker card wire remittance loan withdrawal
        account cheque_book foreign_exchange debit_card credit_card gateway banking_fee card_fee
        card_penalty cheque_return loan_processing cash_withdrawal interest_charge overdraft_fee
    """,
}


def _index():
    groups = defaultdict(set)
    for concept, words in GROUPS.items():
        for word in words.split():
            groups[word].add(concept)
    return dict(groups)


_INDEX = _index()


def purchase_concepts(text):
    """Emit shared evidence for related items, retaining competing interpretations."""
    words = text.split()
    keys = set(words)
    keys.update(a + "_" + b for a, b in zip(words, words[1:]))
    found = {concept for k in keys for concept in _INDEX.get(k, ())}
    return sorted(found)
