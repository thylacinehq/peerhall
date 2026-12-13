-- KTU B.Tech 2024 scheme, Semester 5 Computer Science: the real reference data the app ships.
-- PRODUCTION data, safe to apply anywhere. No people, classes, files or fictional colleges (supabase/seed.sql is the
-- fictional fixture set and never goes to production). Idempotent: every insert is "on conflict do nothing" on the
-- table's natural key, and the academic model is filled by private.sync_legacy_to_academic(), which is idempotent too.
--
-- Source: the prototype's seed (prototype/src/data/seed.ts), read from college-hosted copies of the KTU syllabus
-- (Vidya Academy and SJCET Palai, fetched 2026-12-10; ktu.edu.in serves it through a script). Topic names are
-- shortened from the module text. Counts: 1 university, 1 college, 1 program, 5 courses, 20 modules, 111 topics, 111 topic keys.
-- Course codes are KTU's (PCCST502 and so on). The college is marked unconfirmed (orgs.trust) until a person from it confirms.

insert into public.universities (name, short, country)
values ('APJ Abdul Kalam Technological University', 'KTU', 'IN')
on conflict do nothing;

-- The only college. Real, but nobody from it has confirmed the record: orgs.trust stays 'unconfirmed' (see the sync below).
insert into public.colleges (university_id, name, short, city)
select u.id, 'Muthoot Institute of Technology and Science', 'MITS', 'Varikoli, Puthencruz, Ernakulam'
  from public.universities u where u.short = 'KTU'
on conflict do nothing;

insert into public.programs (university_id, code, name)
select u.id, 'CSE', 'B.Tech Computer Science' from public.universities u where u.short = 'KTU'
on conflict do nothing;

insert into public.subjects (program_id, semester, code, course_code, name, credits)
select p.id, v.semester, v.code, v.course_code, v.name, v.credits
  from (values
  (5, 'DAA', 'PCCST502', 'Design and Analysis of Algorithms', '4'),
  (5, 'CN', 'PCCST501', 'Computer Networks', '4'),
  (5, 'ML', 'PCCST503', 'Machine Learning', '3'),
  (5, 'AI', 'PECST522', 'Artificial Intelligence', '3'),
  (5, 'MC', 'PBCST504', 'Microcontrollers', '4')
  ) as v (semester, code, course_code, name, credits)
  join public.universities u on u.short = 'KTU'
  join public.programs p on p.university_id = u.id and p.code = 'CSE'
on conflict do nothing;

insert into public.modules (subject_id, position, name)
select s.id, v.position, v.name
  from (values
  ('DAA', 1, 'Analysis, recurrences and AVL trees'),
  ('DAA', 2, 'Disjoint sets, graphs, divide and conquer'),
  ('DAA', 3, 'Greedy, dynamic programming, backtracking'),
  ('DAA', 4, 'Branch and bound, complexity, randomized algorithms'),
  ('CN', 1, 'Internet and application layer'),
  ('CN', 2, 'Transport and network layer'),
  ('CN', 3, 'Data link layer and wireless'),
  ('CN', 4, 'Network management and physical layer'),
  ('ML', 1, 'Introduction, estimation and regression'),
  ('ML', 2, 'Classification'),
  ('ML', 3, 'SVM and neural networks'),
  ('ML', 4, 'Unsupervised learning and ensembles'),
  ('AI', 1, 'Introduction to AI'),
  ('AI', 2, 'Search'),
  ('AI', 3, 'Knowledge-based agents'),
  ('AI', 4, 'Reinforcement learning'),
  ('MC', 1, 'ARM Cortex-M architecture'),
  ('MC', 2, 'STM32 and peripheral programming'),
  ('MC', 3, 'Communication protocols and USB'),
  ('MC', 4, 'IoT, wireless, RTOS and TrustZone')
  ) as v (subject_code, position, name)
  join public.universities u on u.short = 'KTU'
  join public.programs p on p.university_id = u.id and p.code = 'CSE'
  join public.subjects s on s.program_id = p.id and s.code = v.subject_code
on conflict do nothing;

insert into public.topic_keys (key, name)
values
  ('asymptotic-notation', 'Asymptotic notation'),
  ('best-worst-and-average-case', 'Best, worst and average case'),
  ('recurrences', 'Recurrences'),
  ('recursion-tree-and-substitution', 'Recursion tree and substitution'),
  ('master-theorem', 'Master theorem'),
  ('avl-trees', 'AVL trees'),
  ('disjoint-sets', 'Disjoint sets'),
  ('bfs-and-dfs', 'BFS and DFS'),
  ('strongly-connected-components', 'Strongly connected components'),
  ('topological-sort', 'Topological sort'),
  ('merge-sort', 'Merge sort'),
  ('strassen-s-matrix-multiplication', 'Strassen''s matrix multiplication'),
  ('fractional-knapsack', 'Fractional knapsack'),
  ('kruskal', 'Kruskal'),
  ('prim', 'Prim'),
  ('single-source-shortest-path', 'Dijkstra'),
  ('floyd-warshall', 'Floyd-Warshall'),
  ('knapsack-dp', '0/1 knapsack'),
  ('matrix-chain-multiplication', 'Matrix chain multiplication'),
  ('n-queens', 'N-Queens'),
  ('branch-and-bound', 'Branch and bound'),
  ('travelling-salesman', 'Travelling salesman'),
  ('p-np-and-np-complete', 'P, NP and NP-complete'),
  ('clique-and-vertex-cover', 'Clique and vertex cover'),
  ('approximation-algorithms', 'Approximation algorithms'),
  ('bin-packing', 'Bin packing'),
  ('monte-carlo-and-las-vegas', 'Monte Carlo and Las Vegas'),
  ('randomized-quicksort', 'Randomized quicksort'),
  ('layering-osi-tcp-ip', 'Layering (OSI, TCP/IP)'),
  ('http', 'HTTP'),
  ('ftp', 'FTP'),
  ('electronic-mail', 'Electronic mail'),
  ('dns', 'DNS'),
  ('p2p-and-bittorrent', 'P2P and BitTorrent'),
  ('udp', 'UDP'),
  ('stop-and-wait', 'Stop-and-wait'),
  ('go-back-n', 'Go-back-N'),
  ('selective-repeat', 'Selective repeat'),
  ('tcp-and-congestion-control', 'TCP and congestion control'),
  ('socket-programming', 'Socket programming'),
  ('ipv4-addressing-and-cidr', 'IPv4 addressing and CIDR'),
  ('subnetting', 'Subnetting'),
  ('distance-vector-routing', 'Distance vector routing'),
  ('link-state-routing', 'Link state routing'),
  ('multicast-routing', 'Multicast routing'),
  ('ipv6-and-qos', 'IPv6 and QoS'),
  ('error-detection-crc-checksum', 'Error detection (CRC, checksum)'),
  ('data-link-control', 'Data link control'),
  ('random-access-aloha-csma', 'Random access (ALOHA, CSMA)'),
  ('ethernet-and-vlan', 'Ethernet and VLAN'),
  ('connecting-devices', 'Connecting devices'),
  ('wireless-lans', 'Wireless LANs'),
  ('mobile-ip', 'Mobile IP'),
  ('asn-1-and-snmp', 'ASN.1 and SNMP'),
  ('data-and-signals', 'Data and signals'),
  ('digital-transmission', 'Digital transmission'),
  ('analog-transmission', 'Analog transmission'),
  ('bandwidth-utilisation', 'Bandwidth utilisation'),
  ('transmission-media', 'Transmission media'),
  ('ml-paradigms', 'ML paradigms'),
  ('mle-and-map', 'MLE and MAP'),
  ('feature-representation-and-loss', 'Feature representation and loss'),
  ('linear-regression', 'Linear regression'),
  ('gradient-descent', 'Gradient descent'),
  ('logistic-regression', 'Logistic regression'),
  ('naive-bayes', 'Naive Bayes'),
  ('knn', 'KNN'),
  ('decision-trees-id3', 'Decision trees (ID3)'),
  ('support-vector-machines', 'Support vector machines'),
  ('kernel-functions', 'Kernel functions'),
  ('perceptron-and-neural-networks', 'Perceptron and neural networks'),
  ('activation-functions', 'Activation functions'),
  ('backpropagation', 'Backpropagation'),
  ('hierarchical-clustering', 'Hierarchical clustering'),
  ('k-means', 'K-means'),
  ('pca', 'PCA'),
  ('multidimensional-scaling', 'Multidimensional scaling'),
  ('ensemble-learning', 'Ensemble learning'),
  ('cross-validation-and-bias-variance', 'Cross validation and bias-variance'),
  ('foundation-and-history-of-ai', 'Foundation and history of AI'),
  ('agents-and-environments', 'Agents and environments'),
  ('problem-solving-agents', 'Problem-solving agents'),
  ('uninformed-search', 'Uninformed search'),
  ('heuristic-functions', 'Heuristic functions'),
  ('a-search', 'A* search'),
  ('constraint-satisfaction', 'Constraint satisfaction'),
  ('minimax-and-alpha-beta', 'Minimax and alpha-beta'),
  ('wumpus-world', 'Wumpus world'),
  ('propositional-logic', 'Propositional logic'),
  ('first-order-logic', 'First-order logic'),
  ('inference-in-first-order-logic', 'Inference in first-order logic'),
  ('forward-and-backward-chaining', 'Forward and backward chaining'),
  ('passive-reinforcement-learning', 'Passive reinforcement learning'),
  ('active-reinforcement-learning-q-learning', 'Active reinforcement learning (Q-learning)'),
  ('policy-search', 'Policy search'),
  ('apprenticeship-and-inverse-rl', 'Apprenticeship and inverse RL'),
  ('embedded-systems-and-embedded-c', 'Embedded systems and embedded C'),
  ('cortex-m-series', 'Cortex-M series'),
  ('registers-memory-and-buses', 'Registers, memory and buses'),
  ('stm32u575-and-the-hal', 'STM32U575 and the HAL'),
  ('gpio-displays-and-keypad', 'GPIO, displays and keypad'),
  ('adc-and-dac', 'ADC and DAC'),
  ('interrupts-and-timers', 'Interrupts and timers'),
  ('usart', 'USART'),
  ('i2c-and-spi', 'I2C and SPI'),
  ('can', 'CAN'),
  ('usb-hid', 'USB HID'),
  ('iot-mqtt-and-coap', 'IoT, MQTT and CoAP'),
  ('gsm-bluetooth-and-lora', 'GSM, Bluetooth and LoRa'),
  ('rtos-and-freertos', 'RTOS and FreeRTOS'),
  ('arm-trustzone', 'ARM TrustZone')
on conflict do nothing;

insert into public.topics (module_id, name, topic_key_id)
select m.id, v.name, k.id
  from (values
  ('DAA', 1, 'Asymptotic notation', 'asymptotic-notation'),
  ('DAA', 1, 'Best, worst and average case', 'best-worst-and-average-case'),
  ('DAA', 1, 'Recurrences', 'recurrences'),
  ('DAA', 1, 'Recursion tree and substitution', 'recursion-tree-and-substitution'),
  ('DAA', 1, 'Master theorem', 'master-theorem'),
  ('DAA', 1, 'AVL trees', 'avl-trees'),
  ('DAA', 2, 'Disjoint sets', 'disjoint-sets'),
  ('DAA', 2, 'BFS and DFS', 'bfs-and-dfs'),
  ('DAA', 2, 'Strongly connected components', 'strongly-connected-components'),
  ('DAA', 2, 'Topological sort', 'topological-sort'),
  ('DAA', 2, 'Merge sort', 'merge-sort'),
  ('DAA', 2, 'Strassen''s matrix multiplication', 'strassen-s-matrix-multiplication'),
  ('DAA', 3, 'Fractional knapsack', 'fractional-knapsack'),
  ('DAA', 3, 'Kruskal', 'kruskal'),
  ('DAA', 3, 'Prim', 'prim'),
  ('DAA', 3, 'Dijkstra', 'single-source-shortest-path'),
  ('DAA', 3, 'Floyd-Warshall', 'floyd-warshall'),
  ('DAA', 3, '0/1 knapsack', 'knapsack-dp'),
  ('DAA', 3, 'Matrix chain multiplication', 'matrix-chain-multiplication'),
  ('DAA', 3, 'N-Queens', 'n-queens'),
  ('DAA', 4, 'Branch and bound', 'branch-and-bound'),
  ('DAA', 4, 'Travelling salesman', 'travelling-salesman'),
  ('DAA', 4, 'P, NP and NP-complete', 'p-np-and-np-complete'),
  ('DAA', 4, 'Clique and vertex cover', 'clique-and-vertex-cover'),
  ('DAA', 4, 'Approximation algorithms', 'approximation-algorithms'),
  ('DAA', 4, 'Bin packing', 'bin-packing'),
  ('DAA', 4, 'Monte Carlo and Las Vegas', 'monte-carlo-and-las-vegas'),
  ('DAA', 4, 'Randomized quicksort', 'randomized-quicksort'),
  ('CN', 1, 'Layering (OSI, TCP/IP)', 'layering-osi-tcp-ip'),
  ('CN', 1, 'HTTP', 'http'),
  ('CN', 1, 'FTP', 'ftp'),
  ('CN', 1, 'Electronic mail', 'electronic-mail'),
  ('CN', 1, 'DNS', 'dns'),
  ('CN', 1, 'P2P and BitTorrent', 'p2p-and-bittorrent'),
  ('CN', 2, 'UDP', 'udp'),
  ('CN', 2, 'Stop-and-wait', 'stop-and-wait'),
  ('CN', 2, 'Go-back-N', 'go-back-n'),
  ('CN', 2, 'Selective repeat', 'selective-repeat'),
  ('CN', 2, 'TCP and congestion control', 'tcp-and-congestion-control'),
  ('CN', 2, 'Socket programming', 'socket-programming'),
  ('CN', 2, 'IPv4 addressing and CIDR', 'ipv4-addressing-and-cidr'),
  ('CN', 2, 'Subnetting', 'subnetting'),
  ('CN', 2, 'Distance vector routing', 'distance-vector-routing'),
  ('CN', 2, 'Link state routing', 'link-state-routing'),
  ('CN', 2, 'Multicast routing', 'multicast-routing'),
  ('CN', 2, 'IPv6 and QoS', 'ipv6-and-qos'),
  ('CN', 3, 'Error detection (CRC, checksum)', 'error-detection-crc-checksum'),
  ('CN', 3, 'Data link control', 'data-link-control'),
  ('CN', 3, 'Random access (ALOHA, CSMA)', 'random-access-aloha-csma'),
  ('CN', 3, 'Ethernet and VLAN', 'ethernet-and-vlan'),
  ('CN', 3, 'Connecting devices', 'connecting-devices'),
  ('CN', 3, 'Wireless LANs', 'wireless-lans'),
  ('CN', 3, 'Mobile IP', 'mobile-ip'),
  ('CN', 4, 'ASN.1 and SNMP', 'asn-1-and-snmp'),
  ('CN', 4, 'Data and signals', 'data-and-signals'),
  ('CN', 4, 'Digital transmission', 'digital-transmission'),
  ('CN', 4, 'Analog transmission', 'analog-transmission'),
  ('CN', 4, 'Bandwidth utilisation', 'bandwidth-utilisation'),
  ('CN', 4, 'Transmission media', 'transmission-media'),
  ('ML', 1, 'ML paradigms', 'ml-paradigms'),
  ('ML', 1, 'MLE and MAP', 'mle-and-map'),
  ('ML', 1, 'Feature representation and loss', 'feature-representation-and-loss'),
  ('ML', 1, 'Linear regression', 'linear-regression'),
  ('ML', 1, 'Gradient descent', 'gradient-descent'),
  ('ML', 2, 'Logistic regression', 'logistic-regression'),
  ('ML', 2, 'Naive Bayes', 'naive-bayes'),
  ('ML', 2, 'KNN', 'knn'),
  ('ML', 2, 'Decision trees (ID3)', 'decision-trees-id3'),
  ('ML', 3, 'Support vector machines', 'support-vector-machines'),
  ('ML', 3, 'Kernel functions', 'kernel-functions'),
  ('ML', 3, 'Perceptron and neural networks', 'perceptron-and-neural-networks'),
  ('ML', 3, 'Activation functions', 'activation-functions'),
  ('ML', 3, 'Backpropagation', 'backpropagation'),
  ('ML', 4, 'Hierarchical clustering', 'hierarchical-clustering'),
  ('ML', 4, 'K-means', 'k-means'),
  ('ML', 4, 'PCA', 'pca'),
  ('ML', 4, 'Multidimensional scaling', 'multidimensional-scaling'),
  ('ML', 4, 'Ensemble learning', 'ensemble-learning'),
  ('ML', 4, 'Cross validation and bias-variance', 'cross-validation-and-bias-variance'),
  ('AI', 1, 'Foundation and history of AI', 'foundation-and-history-of-ai'),
  ('AI', 1, 'Agents and environments', 'agents-and-environments'),
  ('AI', 1, 'Problem-solving agents', 'problem-solving-agents'),
  ('AI', 2, 'Uninformed search', 'uninformed-search'),
  ('AI', 2, 'Heuristic functions', 'heuristic-functions'),
  ('AI', 2, 'A* search', 'a-search'),
  ('AI', 2, 'Constraint satisfaction', 'constraint-satisfaction'),
  ('AI', 2, 'Minimax and alpha-beta', 'minimax-and-alpha-beta'),
  ('AI', 3, 'Wumpus world', 'wumpus-world'),
  ('AI', 3, 'Propositional logic', 'propositional-logic'),
  ('AI', 3, 'First-order logic', 'first-order-logic'),
  ('AI', 3, 'Inference in first-order logic', 'inference-in-first-order-logic'),
  ('AI', 3, 'Forward and backward chaining', 'forward-and-backward-chaining'),
  ('AI', 4, 'Passive reinforcement learning', 'passive-reinforcement-learning'),
  ('AI', 4, 'Active reinforcement learning (Q-learning)', 'active-reinforcement-learning-q-learning'),
  ('AI', 4, 'Policy search', 'policy-search'),
  ('AI', 4, 'Apprenticeship and inverse RL', 'apprenticeship-and-inverse-rl'),
  ('MC', 1, 'Embedded systems and embedded C', 'embedded-systems-and-embedded-c'),
  ('MC', 1, 'Cortex-M series', 'cortex-m-series'),
  ('MC', 1, 'Registers, memory and buses', 'registers-memory-and-buses'),
  ('MC', 2, 'STM32U575 and the HAL', 'stm32u575-and-the-hal'),
  ('MC', 2, 'GPIO, displays and keypad', 'gpio-displays-and-keypad'),
  ('MC', 2, 'ADC and DAC', 'adc-and-dac'),
  ('MC', 2, 'Interrupts and timers', 'interrupts-and-timers'),
  ('MC', 3, 'USART', 'usart'),
  ('MC', 3, 'I2C and SPI', 'i2c-and-spi'),
  ('MC', 3, 'CAN', 'can'),
  ('MC', 3, 'USB HID', 'usb-hid'),
  ('MC', 4, 'IoT, MQTT and CoAP', 'iot-mqtt-and-coap'),
  ('MC', 4, 'GSM, Bluetooth and LoRa', 'gsm-bluetooth-and-lora'),
  ('MC', 4, 'RTOS and FreeRTOS', 'rtos-and-freertos'),
  ('MC', 4, 'ARM TrustZone', 'arm-trustzone')
  ) as v (subject_code, position, name, key)
  join public.universities u on u.short = 'KTU'
  join public.programs p on p.university_id = u.id and p.code = 'CSE'
  join public.subjects s on s.program_id = p.id and s.code = v.subject_code
  join public.modules m on m.subject_id = s.id and m.position = v.position
  join public.topic_keys k on k.key = v.key
on conflict do nothing;

-- Mirror into the academic model (orgs, curricula, courses, curriculum_courses, syllabus_nodes, concepts).
-- The college lands there with trust 'unconfirmed', source 'legacy-seed', exactly as in academic_backfill.
select private.sync_legacy_to_academic();
