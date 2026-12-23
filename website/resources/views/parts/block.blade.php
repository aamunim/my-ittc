{{-- A section staff made themselves: text and picture, a video, cards or a banner. $block: Item. --}}
@php
    use App\Support\Html;
    use App\Support\Media;
    $layout = $block->layout ?: 'words';
    $heading = $block->show_title ? $block->t('title') : null;
    $note = $block->t('note');
    $body = in_array($layout, ['words', 'video']) ? $block->t('body') : null;
    $image = in_array($layout, ['words', 'banner']) ? $block->image : null;
    $video = $layout === 'video' ? $block->video() : null;
    $side = $block->side ?: 'left';
@endphp
@if ($layout === 'banner')
    <div @class(['sign', "at-$side"]) style="--dark:{{ ($block->dark ?? 60) / 100 }}">
        @if ($image)
            <picture>
                @if ($block->image_small)<source media="(max-width:860px)" srcset="{{ Media::url($block->image_small) }}">@endif
                <img src="{{ Media::url($image) }}" alt="" loading="lazy">
            </picture>
        @endif
        <div class="wrap"><div class="says">
@elseif ($layout === 'cards')
    <div class="wrap"><div class="says at-middle">
@else
    <div @class(['wrap', 'halves', "at-$side", 'lone' => ! $image && ! $video])><div class="says">
@endif
    @if (filled($heading))<h2>{{ $heading }}</h2>@endif
    @if (filled($note))<p class="lede">{!! nl2br(e($note)) !!}</p>@endif
    @if (filled($body))<div class="prose">{!! Html::show($body) !!}</div>@endif
    @if ($layout === 'cards')
        </div>
        @if ($cards = App\Support\Rows::show(config('site.cards'), $block->cards))
            <div class="deck">
                @foreach ($cards as $card)
                    <{!! $card['url'] ? 'a href="'.e($card['url']).'"' : 'div' !!} class="box">
                        @if ($card['image'])<img src="{{ Media::url($card['image']) }}" alt="" loading="lazy">@elseif ($card['icon'])<i class="arch"><x-icon :name="$card['icon']"/></i>@endif
                        @if (filled($card['title']))<h3>{{ $card['title'] }}</h3>@endif
                        @if (filled($card['text']))<p>{!! nl2br(e($card['text'])) !!}</p>@endif
                    </{{ $card['url'] ? 'a' : 'div' }}>
                @endforeach
            </div>
        @endif
        <div class="says at-middle">
    @endif
    @if ($block->buttons()->isNotEmpty())<p class="acts">@foreach ($block->buttons() as [$text, $url, $look])<a class="btn {{ in_array($look, ['gold', 'clear']) ? $look : "look-$look" }}" href="{{ $url }}">{{ $text }}</a>@endforeach</p>@endif
</div>
@if ($video)<x-video :id="$video" :href="$block->link" :title="$block->t('title')"/>@elseif ($layout === 'words' && $image)<img src="{{ Media::url($image) }}" alt="" loading="lazy">@endif
</div>
@if ($layout === 'banner')</div>@endif
