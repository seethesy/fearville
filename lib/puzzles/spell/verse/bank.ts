// The lines a free puzzle's verse is built from. For the server only: with the
// word lists this gives every answer away.
//
// A marked line has one blank, `{}`, for one kind of word. A written line
// belongs to one word that fits no kind. A closing line takes any word, because
// it only names the word and never uses it in the sentence.
//
// Every pairing of a word and a line has been read, and `read-pairings.txt`
// records them. After a change here, run `scripts/spell-pairings.mjs`: it shows
// the pairings nobody has read yet.

/** The words of each kind. A word may be of several kinds. */
export const KINDS = {
  // An object a person could bring, hide or steal.
  thing: `anchor anvil armor arrow badge bag ball banner bar barrel basket beacon bead beaker bell
    belt blade blanket book boot bottle bow bowl box bracelet bridle brooch broom bucket buckle
    bugle bullet button candle cane cannon canoe cap card cart casket chain chair chalice chisel
    cloak clock club coat coffin coin collar comb compass cord cradle crate crown cup dagger dart
    diamond diary disc doll dress drum earring easel fiddle flag flute gem glove goblet gown guitar
    hammer harp hat hatchet helmet hoe hood hook horn jacket jar jewel journal jug kettle key kite
    knife ladder ladle lamp lance lantern latch leash lens letter lever lid lock locket lute mallet
    map marble mask mat medal mirror mug nail necklace needle net noose note oar organ package pail
    painting pan parcel pearl pebble peg pen pencil pendant piano picture pillow pin pipe pistol
    plate platter portrait pot pouch puppet purse quilt rag rake razor relic ribbon ring robe rod
    rope ruby rug sack saddle sandal scroll shawl shield shirt shoe shovel sickle skull sled sling
    spade spear spike spoon staff statue stick stone stool sword table tablet tankard tapestry
    thimble thread tile token tool torch toy trap tray trinket trumpet trunk urn vase veil vial
    violin wallet wand watch wedge wheel whip whistle wreath`,
  creature: `ant ape badger bat bear beast beaver bee beetle bird boar bug bull calf camel cat
    cobra cow coyote crab crane cricket crow deer dog donkey dove dragon duck eagle eel elephant
    elk falcon ferret fly foal fox frog goat goose gorilla gull hare hawk hen heron hornet horse
    hound insect jackal lamb leopard lion lizard locust maggot magpie mammoth mole monkey monster
    moose mosquito moth mouse mule newt otter owl panther parrot peacock pheasant pig pigeon pony
    rabbit ram rat raven reptile robin rodent rooster scorpion seal serpent shark sheep shrew slug
    snail snake sparrow spider squirrel stag stallion stork swallow swan tiger toad tortoise turtle
    viper vulture wasp weasel whale wolf worm wren`,
  person: `actor artist aunt author baker banker barber baron beggar boy bride brother builder
    butcher butler captain child clerk clown cook cousin coward dancer daughter dealer deputy
    doctor driver duchess duke earl emperor enemy farmer father fool friend gambler gardener
    general genius ghost giant girl groom guard guest guide heir hermit hero heroine hostess hunter
    inventor jailer janitor jester jeweler judge juggler killer king knight lady landlord lawyer
    liar lodger madman maid major maniac mariner master mayor merchant miller miner minstrel monk
    mother musician nephew niece nomad nurse orphan outlaw owner painter parent partner patient
    peasant peddler pilgrim pilot pirate player plumber poet porter prince princess prisoner queen
    ranger rebel rider robber sailor scholar servant sheriff singer sister smuggler soldier
    sorcerer spy squire stranger student surgeon tailor teacher tenant thief tourist trader traitor
    traveler twin tyrant uncle usher victim visitor waiter waitress warden warrior widow widower
    witch witness wizard writer`,
  // A part of the body, one of it or a pair.
  body: `ankle arm back belly brow cheek chest chin ear elbow face finger foot forehead hand head
    heel hip jaw knee leg lip neck nose palm rib shin shoulder skull spine stomach throat thumb toe
    tongue wrist`,
  // A place outdoors, or a building.
  place: `abbey alley altar arena barn bay beach bog bridge cabin camp canal canyon castle cave
    cavern cemetery chapel church circus city clearing cliff coast college colony convent cottage
    court creek crypt dam den desert ditch dock factory farm ferry field forest forge fort fountain
    garden gate glacier glen grove gully harbor heath hill hospital hotel hut inn island jail
    jungle kennel lagoon lair lake lane library manor mansion market marsh meadow mill mine moat
    monument moor mountain museum oasis ocean orchard palace park pasture path pier plain plateau
    pond port prison pyramid quarry ranch ravine reef ridge river road ruin sea shed shore shrine
    spring square stable stream street swamp temple theater tomb tower town trail tunnel valley
    vault village vineyard volcano well wharf wood yard`,
  // A part of a house.
  house: `alcove attic balcony basement bath bed bedroom bench bookcase cabinet ceiling cellar
    chamber chimney closet corner corridor couch cupboard curtain desk door doorway drain drawer
    fence floor furnace grate hall hallway hearth kitchen landing ledge loft mantel nursery oven
    pantry parlor passage piano pillar porch railing roof room rug shelf shutter sink sofa stair
    stairway step stove study terrace trapdoor wall wardrobe window`,
  // Stuff with no "a": a powder, a liquid, a metal, a cloth.
  stuff: `amber ash blood brass brine bronze cedar chalk clay coal copper cotton dew dirt dust
    ebony fire foam glass glue gold granite grass gravel grease hay honey ice incense ink iron
    ivory lace lard lead leather lime linen marble moss mud nectar oil paint paper perfume plaster
    poison pollen powder resin rust salt sand satin silk silver slate slime smoke soap soil soot
    steam steel straw sugar sulfur tar timber tin varnish velvet venom vinegar water wax wool`,
  // One of a food that can be counted.
  food: `almond apple apricot bean berry biscuit bun cabbage cake carrot cherry chestnut cookie egg
    fig grape leek lemon loaf melon muffin mushroom olive onion orange parsnip peach peanut pear
    pie plum potato pudding pumpkin radish raisin tart tomato turnip walnut`,
  foodmass: `bacon barley beef bread broth butter cheese chicken cider coffee corn cream custard
    dessert dinner dough fish flour fruit garlic ginger gravy ham honey jam jelly lamb lettuce meal
    meat milk mustard mutton oatmeal parsley pastry pepper pork porridge rice roast salad salmon
    salt sauce soup spinach stew sugar supper syrup tea toast turkey veal wine`,
  feeling: `anger anguish anxiety comfort courage delight despair doubt dread envy fear fury glee
    gloom greed grief guilt hatred honor hope horror hunger jealousy joy kindness laughter love
    madness malice mercy misery pain panic passion patience pity pleasure pride rage regret remorse
    sadness scorn shame sorrow spite sympathy terror thirst trust vanity wrath`,
  // A time that needs no "the" and goes with "before", "until" and "since".
  time: `autumn dawn daylight dusk evening midnight morning noon spring summer sunrise sunset
    winter`,
  // Weather and lights in the sky, with "the".
  sky: `blizzard breeze cloud cold comet darkness dawn drizzle drought dusk eclipse flood fog frost
    gale hail heat mist moon rain sleet smoke snow storm sun sunlight tempest thunder tide tornado
    twilight wind`,
  // How a person is or feels. Each may follow "so" and stand before "ones".
  adjwho: `aged angry anxious arrogant bashful bitter bold bored brave brutal calm careful cautious
    cheerful clever clumsy cold cowardly crafty cruel cunning curious cynical daring dead
    devious devoted drowsy eager elegant evil faithful fearful fearless feeble fierce fiery foolish
    frail frantic furious gallant gaunt gentle ghastly ghostly gloomy graceful greedy grim guilty
    handsome happy harsh hasty haughty helpless holy honest hopeful hopeless horrible hostile
    humble hungry idle innocent jealous jolly joyful joyous kind lazy lonely loyal lucky mad mean
    meek merciful merry mild miserly modest morbid nasty nervous noble obedient odd old pale
    patient peaceful pious polite proud quiet ragged reckless restless ruthless sad savage scared
    selfish serene shy silent sincere sleepy slow sly smug sober solemn sorry stern strange strong
    stubborn sullen tender terrible thin thirsty timid tired tragic truthful ugly unhappy
    unlucky vain vicious violent weak weary wicked wild wise young`,
  // How a thing or place looks or is.
  adjwhat: `ancient bare black bleak blue broken brown buried burnt cold crimson crooked cursed
    damp dark dead deserted dim distant dreary dry dusty eastern eerie empty filthy first frozen
    ghostly gloomy golden grand gray green grim haunted hidden holy iron last little lonely lost
    marble misty muddy mystic narrow nearby nearest new northern old orange other pale peculiar
    pink plain purple quiet rear red remote rotten ruined rusty sacred scarlet secret shabby silent
    silver sinister small smoky solitary southern square stone strange sunken tall tiny twisted
    ugly unlucky upper vacant violet wet white wicked wild wooden wrong yellow`,
  number: `two three four five six seven eight nine ten eleven twelve thirteen fifteen sixteen twenty thirty forty fifty
    sixty seventy eighty ninety`,
  // To do something, with nothing after it.
  do: `answer appear arise awake beg bleed blink bow breathe burn choke climb cough crawl creep cry
    dance dig disagree dream drift drink drown eat escape fade faint fall flee float fly forget
    forgive freeze gamble grieve grin grow grumble hesitate hide howl hum hunt hurry kneel knock
    laugh leap leave lie limp linger listen marry melt moan mourn mumble mutter nod obey panic pray
    quarrel quit rejoice remain remember repent rest return rise roar rot run scream shiver shout
    shudder sigh sing sink sit sleep smile sneeze snore sob speak stand stare starve stay stir
    stumble suffer swear sweat swim talk tremble vanish wait wake wander watch weep whisper whistle
    yawn yell yield`,
  // Did something, with nothing after it.
  did: `answered appeared arrived awoke begged bled blinked bowed burned came choked climbed
    coughed crawled crept cried danced died dreamed drifted drowned escaped faded fainted fell fled
    flew floated froze giggled grew grinned groaned growled hid howled hummed hurried jumped knelt
    knocked laughed leaned left lied limped listened moaned moved mumbled muttered nodded objected
    paused perished prayed ran remained rested returned roared rose sang sank sat screamed shivered
    shook shouted shrieked shrugged sighed slept slipped smiled snored sobbed spoke stared starved
    stayed stirred stood stumbled suffered sulked swam swore talked trembled turned vanished wailed
    waited walked wandered waved wept whined winced woke yawned yelled`,
  // Something was "stolen", "hidden", "burnt".
  done: `altered bent blessed borrowed bought broken brought buried burned burnt carved caught
    chained chosen claimed copied counted cursed cut damaged denied divided drawn dropped erased
    examined faked finished forged forgiven found given guarded hidden hung hunted ignored imitated
    injured invented killed known locked lost made measured mended moved named noticed opened
    ordered painted planned planted poisoned promised proven punished raised recorded removed
    repaired repeated replaced rescued restored returned revealed reversed rewarded ruined saved
    sealed seen sent shared shown silenced smuggled sold solved spoiled spoken stained stolen
    summoned taken tested told torn touched traced traded trapped twisted undone unlocked used
    wasted wounded woven written`,
  // To do something to "it".
  act: `accept admit alter attack avoid believe betray bless borrow break bring burn bury buy carry
    carve catch chain chase claim clean copy count cover curse cut defeat defend defy deliver deny
    describe destroy disturb divide drop enter examine fear feed fight find finish follow forge
    forget forgive guard hear hide hold hunt imagine imitate inspect invite keep kill know lead
    learn lift lock lose love make measure mend mention mock move name need obey offer open paint
    please poison praise prevent promise protect prove provoke punish raise reach recall refuse
    release remember remove repair repeat replace rescue resist return reveal ruin save say see
    seek sell send serve share shut sign solve speak spoil steal stop study summon swallow take
    tame taste teach tell tempt test touch trade trap trust try unlock use wake want warn wash
    watch wear worship write`,
  // Did something to "it".
  acted: `admitted attacked bent blessed borrowed bought broke brought built buried burned burnt
    called carried carved caught chained chased claimed copied counted cursed cut defied denied
    drew dropped drove dug earned faced feared fed felt fetched followed forged forgot fought found
    freed grew guarded hated heard held hid hit hung hunted ignored invented invited kept killed
    kissed knew left lifted lit locked lost loved made measured mended mocked moved named noticed
    obeyed offered opened owned painted planned planted poisoned praised promised provoked pulled
    pushed raised read refused released removed repaired repeated returned robbed ruined said sang
    saved saw sealed sent served shared shot showed shut signed smelled sold spoiled stole stopped
    struck summoned swore tamed tasted taught threw told took tore touched traded trained trapped
    tried trusted used visited wanted warned washed watched woke won wore wounded wove wrote`,
  tree: `aspen birch bush cedar elm fir hedge holly ivy maple oak palm pine poplar rose spruce tree
    vine willow yew`,
  // How something is done.
  how: `angrily bitterly bravely briefly calmly clumsily coldly cruelly eagerly easily faintly
    fiercely freely gently gladly grandly grimly happily harshly hastily heavily hungrily idly
    kindly lightly loudly madly merrily neatly nicely oddly openly politely proudly quickly quietly
    rapidly rudely sadly secretly silently slowly smoothly softly solemnly sternly suddenly sweetly
    swiftly tenderly timidly vaguely warmly weakly wearily wickedly wildly`,
  // Doing something, with nothing after it.
  doing: `awake bleeding boiling burning calling choking coming coughing crawling creeping crying
    dancing digging dreaming drifting dripping drowning dying falling feeding fighting floating
    flying freezing glowing groaning growing growling hiding howling humming hunting kneeling
    knocking laughing leaking melting moaning mourning moving playing praying prowling ringing
    rising roaming roaring rotting running scowling shaking shining singing sinking sleeping
    smiling smoking snoring sobbing speaking spinning staring starving stirring sulking swearing
    swelling swimming swinging talking thinking ticking turning waiting waking walking watching
    weeping whining winking yawning yelling`,
} as const satisfies Record<string, string>;

export type Kind = keyof typeof KINDS;

/** The lines of each kind. */
export const LINES: Record<Kind, readonly string[]> = {
  thing: [
    'Bury the {} where the road divides.',
    'That {} was never yours to keep.',
    'Bring me the {} the widow left.',
    'Something has moved the {} again.',
    'I would trade my {} for daylight.',
    'Put the {} back where you found it.',
    'Whoever stole the {} is dead.',
    'No one has touched the {} since.',
    'The {} is warm, and no one was here.',
    'There is blood upon the {}.',
  ],
  creature: [
    'Hush, for the {} is listening.',
    'Even the {} will not come near.',
    'Follow the {} and do not look back.',
    'By the eye of the {}, I see you.',
    'Never feed the {} after midnight.',
    'I heard the {} speak your name.',
    'The {} at the window knows me.',
    'It wears the shape of the {}.',
    'The {} was dead when I found it.',
    'The {} has a human voice.',
  ],
  person: [
    'The {} never left this house.',
    'Ask the {} who dug the grave.',
    'I saw the {} walk through the wall.',
    'Trust the {}, but bolt your door.',
    'The {} casts no shadow at noon.',
    'The {} died a year ago today.',
    'Do not let the {} in again.',
    'Only the {} knows what was done.',
    'They found the {} by the river.',
    'The {} is not what you think.',
  ],
  body: [
    'Something cold touched my {}.',
    'I feel its breath against my {}.',
    'Mark your {} with a line of ash.',
    'The chill begins in the {}.',
    'It left a scratch upon my {}.',
    'My {} has not been the same since.',
    'An old wound aches in my {}.',
    'The {} of the statue was warm.',
    'The curse starts with the {}.',
  ],
  place: [
    'Never go near the {} after dark.',
    'Three lights burn beyond the {}.',
    'Something sleeps beneath the {}.',
    'No one returns from the {}.',
    'I heard my name from the {}.',
    'They met in secret by the {}.',
    'The {} is not on any map.',
    'The dogs are afraid of the {}.',
    'We buried it near the {}.',
    'All paths lead to the {} tonight.',
  ],
  house: [
    'Something is scratching at the {}.',
    'Something moved by the {}.',
    'The cold comes from the {}.',
    'Leave one candle by the {}.',
    'She was last seen near the {}.',
    'The cat stares at the {} all night.',
    'The {} was not there yesterday.',
    'Salt the {} before you sleep.',
    'We do not speak of the {}.',
    'Who has been near the {} again?',
  ],
  stuff: [
    'There is {} on the stair.',
    'Pay the ferryman in {}.',
    'All I touch turns to {}.',
    'The dead have no use for {}.',
    'His pockets were full of {}.',
    'My dreams all taste of {}.',
    'They sold his soul for {}.',
    'The bowl is full of {}.',
    'She fed it nothing but {}.',
    'It leaves a trail of {}.',
  ],
  food: [
    'Do not bite the {} she gave you.',
    'The last {} was full of worms.',
    'Leave one {} out for the dead.',
    'One {} lies beside the body.',
    'The {} turned black overnight.',
    'Someone has poisoned the {}.',
    'The curse was inside the {}.',
    'Nobody here will eat the {}.',
  ],
  foodmass: [
    'Leave the {} out for the dead.',
    'The {} turned black overnight.',
    'Someone has poisoned the {}.',
    'The ghost has touched the {}.',
    'Nobody here will eat the {}.',
    'The {} tastes of the grave.',
    'The flies will not go near the {}.',
    'Something is moving in the {}.',
  ],
  feeling: [
    'Feed it nothing but your {}.',
    'There is {} behind that smile.',
    'This house was built on {}.',
    'I have no {} left to give.',
    'It can smell your {}.',
    'The dead feel no {}.',
    'They buried her with her {}.',
    'It lives on {} and moonlight.',
    'I found only {} in that room.',
  ],
  time: [
    'Be home before {}.',
    'No one has slept since {}.',
    'The door stays shut until {}.',
    'By {} it will be too late.',
    'It only walks after {}.',
    'Say nothing of this until {}.',
    'The dead are quiet until {}.',
    'We must be gone by {}.',
  ],
  sky: [
    'The {} knows what we have done.',
    'It came to us with the {}.',
    'Do not speak until the {} is gone.',
    'I call the {} down upon you.',
    'The {} has come too early.',
    'There are voices in the {}.',
    'The {} will not save you.',
    'She vanished with the {}.',
  ],
  adjwho: [
    'The {} ones are first to hear it.',
    'She was {} when they found her.',
    'Why are the children so {}?',
    'You look {} by candlelight.',
    'I was never this {} in life.',
    'None so {} as the newly dead.',
    'The portrait looks {} tonight.',
    'He was {} until the candle died.',
    'It makes the living {}.',
  ],
  adjwhat: [
    'Beware the {} door.',
    'I dreamed of the {} house.',
    'Nothing lives in the {} tower.',
    'We buried him in the {} field.',
    'Take the {} road and be lost.',
    'They locked the {} room for good.',
    'No one rings the {} bell.',
    'Meet me at the {} gate.',
    'Do not open the {} box.',
  ],
  number: [
    'Count to {}, then blow out the candle.',
    'There were {} of us at supper.',
    'Knock {} times and step away.',
    'Only {} of us saw the morning.',
    'It has {} eyes and no mouth.',
    'Light {} candles, and no more.',
    'We dug {} graves and filled one.',
    'The bell rang {} times at noon.',
  ],
  do: [
    'When the bell tolls, {}.',
    'The dead do not {}.',
    'We {} because it told us to.',
    'You will {} before the night is out.',
    'Do not {} until I say your name.',
    'It taught the children to {}.',
    'If you must {}, do it quietly.',
    'I have seen the statue {}.',
    'No one may {} in this house.',
  ],
  did: [
    'The old man {}, and time stopped.',
    'Nobody {} that night but me.',
    'The statue {} when I looked away.',
    'The bride {}, then the groom.',
    'They all {} at the stroke of one.',
    'I {}, and so did my shadow.',
    'It {}, and the lights went out.',
    'The child {} but made no sound.',
    'Something {} beneath the floor.',
  ],
  done: [
    'What was {} will come back.',
    'All of it was {} by morning.',
    'By moonlight it was {}.',
    'It should never have been {}.',
    'It cannot be {} a second time.',
    'They swear it was {} by no one.',
    'Once {}, it belongs to the dark.',
    'It was {} long before we came.',
    'It was {} the night she died.',
  ],
  act: [
    'Do not {} what you cannot name.',
    'They will {} it before dawn.',
    'Only a fool would {} it twice.',
    'No one living may {} this.',
    'I dare not {} it again.',
    'The dead will {} it for you.',
    'It begged me to {} it.',
    'You cannot {} it and live.',
    'Who will {} it when I am gone?',
  ],
  acted: [
    'The stranger {} it and was gone.',
    'Who {} it, if not you?',
    'I {} it once, and I am sorry.',
    'No one {} it and lived.',
    'The widow {} it in secret.',
    'My father {} it before me.',
    'You {} it, and I saw you.',
    'Whoever {} it is still here.',
    'They {} it the night she died.',
  ],
  tree: [
    'Do not dig beneath the {}.',
    'The {} has grown a face.',
    'Something whispers in the {}.',
    'Cut the {} and it will bleed.',
    'The {} was not there last night.',
    'No bird will nest in the {}.',
    'The {} leans closer every night.',
    'Nobody planted that {}.',
  ],
  how: [
    'It moves {} toward the light.',
    'He smiled {} and was gone.',
    'She laughed {} in the dark.',
    'The ghost bowed {} to me.',
    'It sang {} all night long.',
    'The dead man nodded {}.',
    'Something breathed {} beside me.',
    'He knocked {}, then not at all.',
  ],
  doing: [
    'Something is {} in the walls.',
    'Who is {} at this hour?',
    'It was {} when I found it.',
    'She has been {} since noon.',
    'They are {} beneath the ice.',
    'The thing in the well is {} again.',
    'I can see it {} by the gate.',
    'The dead are {} once more.',
  ],
};

/** The one line of a word that fits no kind. */
export const OWN: Readonly<Record<string, string>> = {
  above: 'Footsteps {}, and the house is empty.',
  ace: 'The dead man held the {} of spades.',
  acre: 'Each {} here holds a hundred dead.',
  ado: 'Without further {}, we begin.',
  after: 'She is quieter {} dark.',
  again: 'It is at the door {}.',
  age: 'Great {} is no comfort to the dead.',
  ago: 'It died long {}, and still it walks.',
  aid: 'Cry for {} and hear yourself answer.',
  ail: 'Whatever you {} from, this will cure.',
  aim: 'Take careful {} at its heart.',
  air: 'The {} grew cold, and then it spoke.',
  ale: 'There is something alive in the {}.',
  all: 'We are {} mad here.',
  almost: 'The ritual is {} done.',
  alone: 'You came here {}, and you will stay.',
  always: 'It is {} hungry.',
  and: 'Salt {} iron, and the door will hold.',
  angel: 'The stone {} has turned its head.',
  angle: 'From this {}, it has no face.',
  any: 'Have you {} last words?',
  arc: 'The blade swung in one slow {}.',
  area: 'The {} around the grave is warm.',
  art: 'This is an older {} than burial.',
  aside: 'Step {} and let the coffin pass.',
  ask: 'If you {} its name, it will tell you.',
  ate: 'It {} the light and grew.',
  bad: 'It is {} luck to count them.',
  bait: 'You were the {} all along.',
  ban: 'There is good reason for the {}.',
  base: 'There is a small door at the {}.',
  beat: 'I felt the {} of a heart in the wall.',
  before: 'I have died here {}.',
  behind: 'It is standing {} you.',
  below: 'They are singing {} us.',
  bend: 'Something waits around the {}.',
  beneath: 'Something breathes {} the floor.',
  beside: 'There is an empty grave {} mine.',
  bet: 'I lost the {} and my shadow.',
  between: 'It lives {} the walls.',
  beyond: 'There is nothing {} the gate.',
  big: 'How {} its eyes are in the dark.',
  bin: 'Look in the {} behind the mill.',
  bit: 'It {} me, and now I hear them.',
  bite: 'The {} has begun to itch.',
  bone: 'The flute was carved from {}.',
  car: 'Its lamps lit, the {} drove itself.',
  case: 'They never closed the {}.',
  cast: 'The die is {} and so is the spell.',
  charm: 'This {} will not hold it long.',
  cite: 'Let me {} the older law.',
  clue: 'The first {} was the empty coffin.',
  code: 'They knock in {} on the coffin lid.',
  core: 'The apple was black to the {}.',
  corpse: 'The {} has moved again.',
  cost: 'I will not tell you what it {}.',
  cot: 'The {} was rocking when we came in.',
  cue: 'The organ plays on {}, untouched.',
  cure: 'There is no {} for the bite.',
  danger: 'The bird knows the {} before we do.',
  dare: 'Go in, if you {}.',
  day: 'By {} it is only a coat on a hook.',
  deal: 'No {} with the dark is ever done.',
  dear: 'Come closer, my {}.',
  death: 'You will meet {} at the bridge.',
  debt: 'Every {} is paid at the crossroads.',
  deck: 'There is one death card in the {}.',
  deed: 'The {} is done.',
  deep: 'Dig {}, or it will come back up.',
  demon: 'The {} was polite until the end.',
  dent: 'There is one {} in the coffin lid.',
  dial: 'The shadow on the {} ran backward.',
  diet: 'It keeps to one {}, and that is regret.',
  din: 'Above the {} I heard one voice.',
  dine: 'Tonight we {} with the departed.',
  done: 'What is {} in darkness stays there.',
  dose: 'Take the second {} before midnight.',
  dot: 'One red {} in the snow.',
  due: 'Your debt to the dark is {}.',
  dune: 'The {} has moved, and shows the bones.',
  each: 'There is one grave for {} of us.',
  earn: 'You must {} your way back up.',
  earth: 'The {} on that grave is fresh.',
  ease: 'The latch came open with {}.',
  east: 'Turn to the {} and speak.',
  echo: 'The {} came back before I spoke.',
  edge: 'Stand at the {} and it will call you.',
  ego: 'Feed your {} to the flames.',
  elf: 'The {} asked for my firstborn.',
  else: 'There is no one {} in this mirror.',
  ember: 'One {} is left, and it is watching.',
  end: 'The {} was written first.',
  enough: 'One drop is {} to wake them.',
  eon: 'One {} is not long for the dead.',
  era: 'This {} ends when the candle does.',
  err: 'Those who {} here do not leave.',
  eve: 'On the {} of the feast it wakes.',
  ever: 'No one will {} find us here.',
  far: 'You have come too {} to turn back.',
  fat: 'The {} spits when it hears your name.',
  fate: 'You cannot bargain with {}.',
  fee: 'The ferryman wants his {}.',
  file: 'They walk in single {} to the well.',
  fin: 'One black {} circles in the well.',
  fine: 'It said that I would be {}.',
  fit: 'Two will {} in that grave.',
  flesh: 'The {} forgets. The bone does not.',
  gain: 'What you {} by night is gone by day.',
  gap: 'It looks at us through the {}.',
  get: 'You {} one wish and one warning.',
  gift: 'Do not open the {} it left.',
  gin: 'There is {} in the cup, and worse.',
  give: 'I {} you one night, and no more.',
  glad: 'The dead are {} you came.',
  glint: 'I saw the {} of teeth in the dark.',
  goal: 'It has one {}, and that is your skin.',
  grade: 'The coffin was of the finest {}.',
  grave: 'Something is awake in the {}.',
  great: 'The {} bell has not rung since then.',
  grid: 'Something looks up through the {}.',
  grip: 'Its {} grew colder, and then it let go.',
  grit: 'There was {} in the bed, and grave dirt.',
  gun: 'The {} was loaded with silver.',
  gut: 'I know it in my {}: we are not alone.',
  hair: 'One lock of {} was braided in the rope.',
  hate: 'I do not {} you. I am hungry.',
  heart: 'I heard one {} beat. It was not mine.',
  heed: 'You did not {} the bell.',
  her: 'I still hear {} on the stairs.',
  herd: 'The {} will not graze by the grave.',
  here: 'Something died {}, and is not done.',
  hew: 'They {} the stone before he is dead.',
  him: 'They buried {} with a bell in his hand.',
  hint: 'There was one {}, and it was blood.',
  hire: 'You may {} the dead for one coin.',
  his: 'The shadow was not {}.',
  hot: 'Keep the iron {} and the door shut.',
  hour: 'The {} is late, and the well is awake.',
  icon: 'The {} in the hall is weeping.',
  idea: 'It was never my {} to open it.',
  ill: 'Speak {} of it and it comes.',
  inch: 'Give it one {} and it takes the house.',
  inside: 'It is already {}.',
  into: 'Look {} the well and it looks back.',
  irk: 'Do not {} the thing in the cellar.',
  isle: 'Only the dead can see that {}.',
  item: 'The last {} in the will was a curse.',
  its: 'I know {} name, and it knows mine.',
  kid: 'There was no {} in that photograph.',
  kin: 'The last of my {} are in the wall.',
  lad: 'Go home, {}, while you have one.',
  lag: 'Do not {} behind on the moor.',
  lain: 'Here she has {} since the flood.',
  land: 'This {} was never blessed.',
  lap: 'The cat in my {} has no eyes.',
  late: 'You are too {} to save me.',
  law: 'There is one {} here: do not look up.',
  lay: 'The key {} where the body had been.',
  leaf: 'One black {} fell, and then the tree.',
  lean: 'Do not {} upon that stone.',
  least: 'Fear the one that says the {}.',
  led: 'The lights {} us off the path.',
  legend: 'The {} left out the worst of it.',
  lest: 'Speak softly, {} it hear.',
  let: 'Who {} it into the house?',
  life: 'There is no {} behind those eyes.',
  light: 'Do not trust the {} in the trees.',
  line: 'Do not step over the {}.',
  list: 'My name is next upon the {}.',
  load: 'The hearse is heavy with its {}.',
  log: 'Throw another {} on the pyre.',
  long: 'The night is {} and so are its teeth.',
  lop: 'They {} the tree, and it grows back.',
  lord: 'The {} of this house has no pulse.',
  lore: 'The old {} says to use salt.',
  lot: 'We drew one {}, and it was yours.',
  low: 'The candles burn {} when it is near.',
  lure: 'They use one light to {} you in.',
  man: 'The {} in black is early.',
  mate: 'The crow has lost its {}.',
  men: 'Seven {} went in and one came out.',
  middle: 'There is a hole in the {} of the lake.',
  mile: 'One more {}, and we are lost.',
  mind: 'Do not {} the voices.',
  minute: 'Stay one more {} and stay forever.',
  moment: 'In one {} the candles will go out.',
  month: 'One more {}, and the ice will break.',
  near: 'It is {} when the dogs go quiet.',
  neat: 'The bones lay in one {} row.',
  nest: 'There is hair in the {}, and it is mine.',
  never: 'I have {} seen it blink.',
  nice: 'It has such {} teeth.',
  nigh: 'The hour is {}, and the door is open.',
  night: 'The {} has teeth.',
  nip: 'There is one {} for every tooth.',
  nobody: 'There was {} at the other end.',
  noise: 'Do not make one {} until it passes.',
  nor: 'Neither the living {} the dead may pass.',
  north: 'The needle will not point {}.',
  not: 'I am {} alone in this skin.',
  nothing: 'There is {} in the coffin.',
  now: 'It is behind you {}.',
  ode: 'Read the {} we wrote for the buried.',
  ogre: 'The {} was once a man, and is sorry.',
  omen: 'Three crows are no good {}.',
  once: 'I was alive {}, like you.',
  only: 'You are the {} one who can see me.',
  onto: 'Hold {} the rope and do not look.',
  ore: 'There is {} in the hill, and bones.',
  our: 'This was {} house before it was yours.',
  out: 'The candle went {} by itself.',
  outside: 'Whatever is {} can hear us.',
  over: 'When it is {}, close my eyes.',
  owe: 'You {} the dark one name.',
  own: 'You will wear my face as your {}.',
  pace: 'I hear it {} in the empty room.',
  pal: 'Your old {} is at the window.',
  pang: 'I felt one {}, and then nothing at all.',
  par: 'The hangman is not on {} tonight.',
  part: 'This is the {} where you run.',
  past: 'It is {} midnight, and you are here.',
  pat: 'One soft {} on my shoulder, and no one.',
  pay: 'The living {} and the dead collect.',
  pea: 'One {} beneath the bed kept her awake.',
  peal: 'One {} of the bell and they rise.',
  per: 'One soul {} night, and no more.',
  pet: 'Whatever it is, it was never your {}.',
  pile: 'One bone is missing from the {}.',
  pint: 'One {} of blood, and we are even.',
  pit: 'The {} has no bottom.',
  plea: 'The dark hears no {}.',
  pole: 'The lantern on the {} has no flame.',
  pore: 'I feel it in every {}.',
  post: 'The {} leans where they hanged him.',
  pure: 'Only the {} of heart may pass.',
  race: 'We lost the {} against the dawn.',
  raid: 'They {} the graves by a thin moon.',
  rang: 'The bell {} with no one near it.',
  rant: 'Let him {}. The dead are patient.',
  rap: 'There came one {} upon the coffin lid.',
  rare: 'On {} nights you can hear them.',
  rate: 'At this {} we shall all be ghosts.',
  ray: 'One {} of light and it will burn.',
  real: 'None of this is {}.',
  reed: 'One {} stirs, though there is no wind.',
  rein: 'Give the horse its {}. It knows the way.',
  rely: 'You cannot {} on the living.',
  rent: 'The dead pay no {}.',
  rich: 'The {} are buried just as deep.',
  rid: 'You cannot be {} of me.',
  riddle: 'Answer the {} or stay forever.',
  rig: 'They found the {} with no one aboard.',
  rim: 'Run one wet finger round the {}.',
  riot: 'The crows are in {} over the tower.',
  rip: 'There is one {} in the veil.',
  ripe: 'The hour is {} for haunting.',
  rite: 'The {} must not be broken.',
  rode: 'He {} out headless and came back whole.',
  role: 'Each of us has one {} in this.',
  root: 'The {} has grown round the ribs.',
  row: 'There is an empty grave in every {}.',
  rub: 'If you {} the glass, she looks back.',
  rue: 'You will {} the day you knocked.',
  rued: 'She {} the day she knocked.',
  rumor: 'One {} says that the well is a mouth.',
  rune: 'Carve the {} above your bed.',
  ruse: 'It was all one {} to draw us out.',
  rut: 'The wheel is stuck in its {}.',
  rye: 'The {} is tall, and moves without wind.',
  safe: 'You are not {} in here with me.',
  sail: 'One black {}, and no ship beneath it.',
  sale: 'The house is for {} again.',
  same: 'It was the {} face in every mirror.',
  sap: 'The {} of that tree runs red.',
  scar: 'The {} aches when it is near.',
  scent: 'The hounds have lost the {}.',
  seam: 'The dark comes in at the {}.',
  seat: 'Never take the empty {}.',
  second: 'For one {} the mirror was empty.',
  sect: 'The {} meets below the church.',
  seed: 'Plant this {} in graveyard earth.',
  seer: 'The {} went blind on the night she knew.',
  set: 'The table is {} for one too many.',
  sew: 'They {} the shroud before he is dead.',
  shadow: 'My {} left before I did.',
  she: 'Even now {} waits beneath the ice.',
  side: 'Something knocks from the other {}.',
  silence: 'The {} is worse than the singing.',
  silt: 'They found his boots in the {}.',
  sin: 'Every {} is written in the ledger.',
  since: 'I have not slept {} the funeral.',
  sip: 'Take one {} and forget.',
  sir: 'No one is here, {}, but the dead.',
  sire: 'The beast has no {} and no name.',
  siren: 'The {} sang, and the ship turned.',
  site: 'Nothing grows on this {}.',
  skin: "It wears another man's {}.",
  slid: 'The bolt {} back by itself.',
  slide: 'I heard the bolt {} shut behind us.',
  slot: 'One eye is watching from the {}.',
  smell: 'The {} of the grave is on you.',
  snag: 'There is one {}: you must stay.',
  sole: 'I am the {} survivor.',
  some: 'There are {} who never left.',
  someone: 'Will {} please close his eyes?',
  son: 'He is no {} of mine.',
  song: 'Do not finish the {} it hums.',
  soon: 'They will come for you {}.',
  sore: 'My hands are {} from digging.',
  sort: 'What {} of guest arrives at midnight?',
  soul: 'Leave your {} at the door.',
  sound: 'There was no {}, and then no candle.',
  south: 'Turn {}, and do not stop at the inn.',
  spell: 'Say the {} once, and never again.',
  spit: 'It will {} out the bones by morning.',
  stain: 'The {} on the floor is warm.',
  stake: 'One {}, and aim for the heart.',
  state: 'You should see the {} of the body.',
  sting: 'You will feel the {} and then the cold.',
  stray: 'One {} dog follows every coffin.',
  sum: 'The {} of our sins is thirteen.',
  sure: 'Are you {} you came alone?',
  tag: 'The {} on the toe bears my name.',
  tail: 'I saw the {} before I saw the rest.',
  tale: 'No one survives to tell the {}.',
  tan: 'The book was bound in {} skin.',
  tap: 'Did you hear one {} at the glass?',
  team: 'The black {} pulls an empty hearse.',
  tear: 'One {} is enough to wake it.',
  tenor: 'The {} sings on, though we buried him.',
  term: 'Your {} with the living is over.',
  // oxlint-disable-next-line unicorn/no-thenable -- a word, never awaited
  then: 'The bell rang, and {} it stopped.',
  tie: 'I will {} the knot, and you the noose.',
  tied: 'The knot was {} by no living hand.',
  tier: 'They watch from the highest {}.',
  time: 'The {} is written on your palm.',
  tinge: 'There was one {} of blood in the milk.',
  tip: 'The {} of the tail was still moving.',
  tire: 'The dead never {} of asking.',
  toil: 'They {} all night and dig no hole.',
  toll: 'The bells {} for no one living.',
  ton: 'The lid weighs one {}, yet it moved.',
  tone: 'I did not care for the {} of its voice.',
  too: 'It knows, and it is {} late.',
  top: 'At the {} of the stairs it stopped.',
  tour: 'The {} of the house ends in the crypt.',
  trace: 'They left no {} but the shoes.',
  train: 'The last {} carries no one living.',
  trick: 'It was no {} of the light.',
  trio: 'The {} of crows is back again.',
  trip: 'You will not come back from this {}.',
  true: 'The worst of the tales are {}.',
  truth: 'The {} is buried with her.',
  tune: 'I hum the {} it hums in the wall.',
  under: 'There is a door {} the bed.',
  undo: 'No one can {} what the bell has done.',
  until: 'Do not turn {} I tell you.',
  urge: 'Fight the {} to look behind you.',
  vein: 'The dark runs in every {}.',
  vie: 'Two ghosts {} for one body.',
  voice: 'That {} has no body.',
  war: 'The dead are at {} with the dead.',
  was: 'She {} here, and then she was not.',
  wed: 'They {} at midnight, by the grave.',
  week: 'In one {} there will be none of us.',
  west: 'Bury me facing {}.',
  wide: 'Leave the gate {} and the dead come in.',
  win: 'You cannot {} against the dark.',
  wing: 'One black {} beat against the glass.',
  woe: 'There is only {} beyond this door.',
  word: 'One {} from me and it stops.',
  worn: 'The steps are {} by feet we never see.',
  wound: 'The {} opens when it hears its name.',
  year: 'One night each {}, the well gives back.',
  yes: 'Never say {} to a voice in the dark.',
};

/** The last line of every verse. The word that uses every letter goes here. */
export const CLOSING: readonly string[] = [
  'Say the last word and be still: {}.',
  'One word is left on the fire: {}.',
  'Now all is spoken but {}.',
  'The cauldron whispers it: {}.',
  'Speak it once, and no more: {}.',
  'The ash has spelled it: {}.',
  'The smoke has written it: {}.',
  'The dead repeat one word: {}.',
  'Close the book on one word: {}.',
  'Carved on the lid, one word: {}.',
];

/** Pairings that were read and turned down: they make no sense, or read as a
 * joke. */
export const NOT_WITH: Readonly<Record<string, string>> = {
  'The statue {} when I looked away.': 'arrived came left',
  'She was {} when they found her.':
    'hasty slow merciful miserly careful cautious',
  'Do not {} until I say your name.': 'remain stay linger',
  'Do not {} what you cannot name.': 'name',
  'Follow the {} and do not look back.':
    'ant bee insect locust maggot slug whale',
  'The {} at the window knows me.': 'elephant mammoth shark whale',
  'By the eye of the {}, I see you.': 'maggot worm',
  'I feel its breath against my {}.': 'skull tongue',
  'Mark your {} with a line of ash.': 'skull spine tongue',
  'It left a scratch upon my {}.': 'skull spine tongue',
  'No one returns from the {}.': 'path road street trail',
  'They met in secret by the {}.': 'college colony island jungle plateau',
  'All paths lead to the {} tonight.': 'path road street trail',
  'Leave one candle by the {}.': 'ceiling roof',
  'She was last seen near the {}.': 'ceiling',
  'His pockets were full of {}.':
    'blood brine dew fire foam ink nectar oil paint perfume smoke steam varnish venom vinegar water',
  'The bowl is full of {}.':
    'brass bronze cedar cotton ebony granite ivory lace leather linen marble paper satin silk slate steel timber velvet wool',
  'She fed it nothing but {}.':
    'bronze cedar ebony granite incense marble slate steam timber',
  'It leaves a trail of {}.':
    'brass bronze cedar cotton ebony granite ivory lace leather linen marble satin slate steel timber velvet wool',
  'The last {} was full of worms.': 'bean berry grape raisin',
  'Nobody here will eat the {}.': 'cider coffee milk salt sugar syrup tea wine',
  'Something is moving in the {}.': 'bacon roast toast',
  'It can smell your {}.': 'comfort kindness laughter mercy patience sympathy',
  'The dead feel no {}.': 'honor kindness laughter',
  'I have no {} left to give.': 'gloom horror hunger panic terror thirst',
  'By {} it will be too late.': 'daylight',
  'We must be gone by {}.': 'daylight',
  'There are voices in the {}.': 'comet drought sun',
  'The {} ones are first to hear it.': 'sorry',
  'Why are the children so {}?': 'aged dead old young',
  'You look {} by candlelight.':
    'careful cautious daring hasty lucky merciful miserly obedient silent slow truthful unlucky',
  'I was never this {} in life.': 'dead',
  'None so {} as the newly dead.': 'aged dead old',
  'The portrait looks {} tonight.':
    'careful cautious daring hasty lucky merciful miserly obedient silent slow truthful unlucky',
  'He was {} until the candle died.': 'aged dead',
  'It makes the living {}.': 'aged dead',
  'I dreamed of the {} house.': 'iron',
  'Nothing lives in the {} tower.': 'wild',
  'We buried him in the {} field.':
    'broken buried hidden iron marble rusty secret stone tall twisted vacant wooden',
  'Take the {} road and be lost.':
    'iron marble rusty square tall vacant wooden',
  'They locked the {} room for good.': 'iron rusty wild',
  'No one rings the {} bell.':
    'bare bleak deserted dim empty gloomy misty narrow nearby square vacant wild',
  'Beware the {} door.': 'bare bleak deserted distant misty wild',
  'Meet me at the {} gate.': 'bare bleak buried vacant wild',
  'Do not open the {} box.':
    'bare bleak deserted dim distant dreary eastern gloomy lonely misty nearby nearest northern quiet remote solitary southern upper vacant wild',
  'I have seen the statue {}.':
    'arise disagree forget forgive marry panic remember',
  'When the bell tolls, {}.': 'disagree',
  'Something {} beneath the floor.': 'arrived objected came left escaped fled',
  'The child {} but made no sound.':
    'answered bled burned choked died drowned perished starved lied',
  'No one living may {} this.': 'need want',
  'The dead will {} it for you.': 'fear love need want',
  'You cannot {} it and live.': 'need',
  'It begged me to {} it.': 'need',
  'The stranger {} it and was gone.':
    'feared hated knew loved owned trusted wanted',
  'You {} it, and I saw you.': 'feared hated knew loved owned trusted wanted',
  'It moves {} toward the light.':
    'bitterly briefly clumsily cruelly gladly harshly kindly nicely politely rudely sternly sweetly tenderly vaguely warmly wickedly openly',
  'He smiled {} and was gone.':
    'clumsily harshly heavily loudly neatly rapidly sternly swiftly',
  'She laughed {} in the dark.':
    'clumsily gladly heavily neatly nicely rapidly smoothly solemnly sternly swiftly vaguely',
  'The ghost bowed {} to me.':
    'bitterly cruelly easily freely harshly hungrily idly loudly madly openly rapidly vaguely wickedly wildly',
  'It sang {} all night long.':
    'briefly easily hastily heavily neatly quickly rapidly silently sternly suddenly swiftly vaguely',
  'The dead man nodded {}.':
    'clumsily easily freely harshly hungrily loudly neatly openly smoothly wildly',
  'Something breathed {} beside me.':
    'bitterly bravely clumsily coldly cruelly easily freely gladly grandly idly kindly merrily neatly nicely openly politely proudly secretly solemnly sternly vaguely wickedly',
  'He knocked {}, then not at all.':
    'bitterly bravely coldly cruelly easily freely gladly grandly hungrily kindly nicely openly proudly secretly silently smoothly suddenly sweetly vaguely warmly wickedly',
  'Something is {} in the walls.': 'kneeling',
  'Who is {} at this hour?':
    'boiling burning dripping floating freezing glowing leaking melting rotting shining swelling ticking',
  'She has been {} since noon.':
    'boiling coming dripping leaking melting ringing ticking',
  'They are {} beneath the ice.':
    'boiling dripping flying leaking ringing smoking',
  'I can see it {} by the gate.': 'awake boiling dreaming ringing thinking',
  'The dead are {} once more.':
    'boiling dripping leaking melting ringing swelling ticking',
};
